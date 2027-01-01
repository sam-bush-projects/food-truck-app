// Checks of deploy/ (docs/specs/deploy.md, AC-7 to AC-9): each returns the problems found.
import { BlockList } from "node:net";
import { isDeepStrictEqual as same } from "node:util";
import { parseAllDocuments } from "yaml";

/** The address ranges that aren't public: the network policy blocks them all. */
// prettier-ignore
const BLOCKED = ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.168.0.0/16"];

type Labels = Record<string, string>;
type Selector = { matchLabels?: Labels; matchExpressions?: unknown[] };
type Peer = {
  namespaceSelector?: Selector;
  podSelector?: Selector;
  ipBlock?: { except?: string[] };
};
type Rule = { from?: Peer[]; to?: Peer[]; ports?: { protocol?: string; port?: unknown }[] };
type Security = { runAsNonRoot?: boolean; runAsUser?: number; allowPrivilegeEscalation?: boolean };
type Probe = { httpGet?: { path?: string } };
type Container = {
  env?: { name: string; value?: string; valueFrom?: { secretKeyRef?: unknown } }[];
  resources?: { limits?: { memory?: string } };
  readinessProbe?: Probe;
  livenessProbe?: Probe;
  volumeMounts?: { name: string; mountPath: string }[];
  securityContext?: Security & { capabilities?: { drop?: string[] } };
};
type Pod = {
  securityContext?: Security;
  containers: Container[];
  initContainers?: Container[];
  volumes?: { name: string; persistentVolumeClaim?: { claimName: string } }[];
};
type Spec = {
  replicas?: number;
  strategy?: { type?: string };
  template?: { metadata?: { labels?: Labels }; spec: Pod };
  podSelector?: Selector;
  policyTypes?: string[];
  ingress?: Rule[];
  egress?: Rule[];
};
type Doc = { kind?: string; metadata?: { name?: string }; spec?: Spec };

const deployment = (docs: Doc[]) => docs.find((doc) => doc.kind === "Deployment")?.spec;

export function checkSite(docs: unknown[]): string[] {
  const all = docs as Doc[];
  const site = deployment(all);
  const pod = site?.template?.spec;
  if (!site || !pod) return ["no Deployment"];
  const problems: string[] = [];
  const need = (ok: unknown, problem: string) => void (ok || problems.push(problem));
  need(site.replicas === 1, "replicas must be 1");
  need(site.strategy?.type === "Recreate", "strategy must be Recreate");
  const claims = all.filter((doc) => doc.kind === "PersistentVolumeClaim");
  const data = pod.volumes?.find((volume) =>
    claims.some((claim) => claim.metadata?.name === volume.persistentVolumeClaim?.claimName),
  );
  for (const container of [...pod.containers, ...(pod.initContainers ?? [])]) {
    const security = { ...pod.securityContext, ...container.securityContext };
    need(security.runAsNonRoot === true && security.runAsUser !== 0, "may run as root");
    need(security.allowPrivilegeEscalation === false, "may escalate privileges");
    need(security.capabilities?.drop?.includes("ALL"), "must drop all capabilities");
    need(container.resources?.limits?.memory, "no memory limit");
  }
  for (const container of pod.containers) {
    const mount = container.volumeMounts?.find(({ mountPath }) => mountPath === "/data");
    need(data && mount?.name === data.name, "no volume claim mounted at /data");
    need(container.readinessProbe?.httpGet?.path === "/healthz", "readiness probe not on /healthz");
    need(container.livenessProbe?.httpGet?.path === "/healthz", "liveness probe not on /healthz");
    for (const name of ["SMTP_URL", "HASH_KEY", "ADMIN_EMAIL"]) {
      const entry = container.env?.find((env) => env.name === name);
      need(entry?.valueFrom?.secretKeyRef && !entry.value, `${name} must come from a Secret`);
    }
  }
  return problems;
}

const named = (key: string, value: string) => ({ matchLabels: { [key]: value } });
const peer = (namespace: string, key: string, value: string): Peer => ({
  namespaceSelector: named("kubernetes.io/metadata.name", namespace),
  podSelector: named(key, value),
});
const INGRESS = peer("traefik", "app.kubernetes.io/name", "traefik");
const DNS = peer("kube-system", "k8s-app", "kube-dns");

type Allowed = (peer: Peer) => boolean;
/** Whether a rule names its peers and ports, and every one of them is allowed. */
const only = (peers: Peer[] = [], ports: Rule["ports"], ok: Allowed, port: number, udp = false) =>
  !!peers.length &&
  peers.every(ok) &&
  !!ports?.length &&
  ports.every(
    (p) =>
      (udp && p.protocol === "UDP" ? "TCP" : (p.protocol ?? "TCP")) === "TCP" &&
      p.port === port &&
      !("endPort" in p),
  );

const isPublic = (to: Peer) =>
  same(Object.keys(to), ["ipBlock"]) &&
  BLOCKED.every((range) => to.ipBlock?.except?.includes(range));

export function checkNetworkPolicies(docs: unknown[]): string[] {
  const all = docs as Doc[];
  const labels = deployment(all)?.template?.metadata?.labels ?? {};
  const selects = ({ matchLabels, matchExpressions }: Selector = {}) =>
    !!matchExpressions || Object.entries(matchLabels ?? {}).every(([k, v]) => labels[k] === v);
  // Policies add up, so every one that selects the site's pods counts.
  const policies = all
    .filter((doc) => doc.kind === "NetworkPolicy" && selects(doc.spec?.podSelector))
    .map((doc) => doc.spec!);
  const of = (type: "Ingress" | "Egress") =>
    policies.filter((spec) =>
      (spec.policyTypes ?? ["Ingress", ...(spec.egress ? ["Egress"] : [])]).includes(type),
    );
  const ingress = of("Ingress").flatMap((spec) => spec.ingress ?? []);
  const egress = of("Egress").flatMap((spec) => spec.egress ?? []);
  const problems: string[] = [];
  if (!of("Ingress").length) problems.push("no policy limits ingress to the site");
  if (!of("Egress").length) problems.push("no policy limits egress from the site");
  for (const rule of ingress) {
    if (!only(rule.from, rule.ports, (from) => same(from, INGRESS), 3000))
      problems.push(`ingress from more than Traefik: ${JSON.stringify(rule)}`);
  }
  for (const rule of egress) {
    const dns = only(rule.to, rule.ports, (to) => same(to, DNS), 53, true);
    if (!dns && !only(rule.to, rule.ports, isPublic, 465))
      problems.push(`egress beyond DNS and public mail: ${JSON.stringify(rule)}`);
  }
  return problems;
}

const PRIVATE_IPV6 = /\b(?:f[cd][0-9a-f]{2}|fe80):[0-9a-f]*:[0-9a-f:]*/gi;
const PRIVATE = new BlockList();
for (const range of BLOCKED) {
  const [base, bits] = range.split("/") as [string, string];
  PRIVATE.addSubnet(base, Number(bits));
}

/** `path` is relative to deploy/. YAML files are parsed; every file's text is searched. */
export function checkDeployFile(path: string, text: string): string[] {
  const problems: string[] = [];
  let policy = false;
  for (const document of /\.(ya?ml|json)$/.test(path) ? [...parseAllDocuments(text)] : []) {
    if (document.errors.length) problems.push(`${path}: not valid YAML`);
    const doc = (document.toJS() ?? {}) as Record<string, unknown>;
    if ((doc.kind === "Secret" && (doc.data || doc.stringData)) || doc.secretGenerator)
      problems.push(`${path}: a Secret with a value`);
    policy ||= doc.kind === "NetworkPolicy";
  }
  // A policy's `except` list is the one place a blocked range belongs; 0.0.0.0/0 is everything.
  const searched = (
    policy
      ? text.replace(/except:\s*(\[[^\]]*\]|(\s*-\s*\S+)+)/g, (list) =>
          BLOCKED.reduce((rest, range) => rest.replaceAll(range, ""), list),
        )
      : text
  ).replaceAll("0.0.0.0/0", "");
  const ipv4 = searched.match(/(?<![\d.])\d{1,3}(\.\d{1,3}){3}(?!\.?\d)/g) ?? [];
  const found = ipv4.filter((ip) => PRIVATE.check(ip)).concat(searched.match(PRIVATE_IPV6) ?? []);
  return [...problems, ...found.map((address) => `${path}: private address ${address}`)];
}
