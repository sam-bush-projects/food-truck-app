import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { repoRoot } from "../src/repo.js";

/** The checkers under test. Loaded per test, so each test fails on its own. */
const load = () => import("../src/deploy.js");

const deployDir = join(repoRoot, "deploy");
const read = (path: string) => readFileSync(join(deployDir, path), "utf8");

type Labels = Record<string, string>;
type Peer = Partial<Record<"namespaceSelector" | "podSelector", { matchLabels: Labels }>> & {
  ipBlock?: { cidr: string; except?: string[] };
};
type Rule = { from?: Peer[]; to?: Peer[]; ports?: { protocol: string; port: number }[] };
type Container = {
  env: { name: string; value?: string; valueFrom?: unknown }[];
  resources: { limits: { memory?: string } };
  readinessProbe?: unknown;
  livenessProbe?: { httpGet: { path: string } };
  volumeMounts: { mountPath: string }[];
  securityContext: { runAsUser?: number };
};
type Pod = {
  securityContext: { runAsNonRoot?: boolean; runAsUser?: number };
  containers: [Container];
  volumes: object[];
};
type Doc = {
  kind: string;
  spec: {
    replicas: number;
    strategy: { type: string };
    template: { spec: Pod };
    ingress?: Rule[];
    egress?: Rule[];
  };
};

/** Every document that kustomization.yaml lists, freshly parsed, so a case may change it. */
function manifests(): Doc[] {
  const { resources } = parse(read("k8s/kustomization.yaml")) as { resources: string[] };
  const files = resources.flatMap((file) => parseAllDocuments(read(`k8s/${file}`)));
  return files.map((document) => document.toJS() as Doc);
}
const site = (docs: Doc[]) => docs.find((doc) => doc.kind === "Deployment")!.spec;
const pod = (docs: Doc[]) => site(docs).template.spec;
const container = (docs: Doc[]) => pod(docs).containers[0];
/** The one policy with rules: the default deny has none. */
const rules = (docs: Doc[]) => docs.find((doc) => doc.spec?.egress)!.spec;
const dns = (docs: Doc[]) => rules(docs).egress!.find((rule) => !rule.to?.[0]?.ipBlock)!;
const mail = (docs: Doc[]) => rules(docs).egress!.find((rule) => rule.to?.[0]?.ipBlock)!;
/** One more policy for every pod: policies add up. */
const extraPolicy = (spec: object) => (docs: Doc[]) =>
  void docs.push({ kind: "NetworkPolicy", spec: { podSelector: {}, ...spec } } as unknown as Doc);

type Change = [string, RegExp, (docs: Doc[]) => unknown];
const literal = (name: string): Change => [
  `${name} written in the file`,
  new RegExp(name),
  (docs) => {
    const entry = container(docs).env.find((env) => env.name === name)!;
    delete entry.valueFrom;
    entry.value = "made-up";
  },
];

describe("deploy", () => {
  it("AC-7: the site's manifests pass", async () => {
    expect((await load()).checkSite(manifests())).toEqual([]);
  });

  it.each<Change>([
    ["2 replicas", /replica/i, (d) => (site(d).replicas = 2)],
    ["a rolling update", /Recreate/, (d) => (site(d).strategy.type = "RollingUpdate")],
    ["no volume claim", /claim/i, (d) => (pod(d).volumes = [{ name: "data", emptyDir: {} }])],
    ["a claim not mounted", /claim/i, (d) => (container(d).volumeMounts = [])],
    ["mounted elsewhere", /claim/i, (d) => (container(d).volumeMounts[0]!.mountPath = "/tmp")],
    ["no readiness probe", /readiness/i, (d) => delete container(d).readinessProbe],
    ["liveness elsewhere", /healthz/, (d) => (container(d).livenessProbe!.httpGet.path = "/")],
    ["no memory limit", /memory/i, (d) => delete container(d).resources.limits.memory],
    ["root allowed", /root/i, (d) => delete pod(d).securityContext.runAsNonRoot],
    ["the root user", /root/i, (d) => (container(d).securityContext.runAsUser = 0)],
    literal("SMTP_URL"),
    literal("HASH_KEY"),
    literal("ADMIN_EMAIL"),
  ])("AC-7: %s is reported", async (_, word, change) => {
    const docs = manifests();
    change(docs);
    expect((await load()).checkSite(docs).join("\n")).toMatch(word);
  });

  it("AC-8: the network policies pass", async () => {
    expect((await load()).checkNetworkPolicies(manifests())).toEqual([]);
  });

  it.each<Change>([
    [
      "no policy",
      /ingress/i,
      (d) => d.splice(0, d.length, ...d.filter((x) => x.kind !== "NetworkPolicy")),
    ],
    ["ingress from anyone", /ingress/i, (d) => delete rules(d).ingress![0]!.from],
    [
      "any pod in Traefik's namespace",
      /ingress/i,
      (d) => delete rules(d).ingress![0]!.from![0]!.podSelector,
    ],
    ["another policy that lets all in", /ingress/i, extraPolicy({ ingress: [{}] })],
    ["another policy that lets all out", /egress/i, extraPolicy({ egress: [{}] })],
    ["DNS to anywhere", /egress/i, (d) => delete dns(d).to],
    ["another public port", /egress/i, (d) => mail(d).ports!.push({ protocol: "TCP", port: 443 })],
    ["every public port", /egress/i, (d) => delete mail(d).ports],
    ["a private range left open", /egress/i, (d) => mail(d).to![0]!.ipBlock!.except!.pop()],
  ])("AC-8: %s is reported", async (_, word, change) => {
    const docs = manifests();
    change(docs);
    expect((await load()).checkNetworkPolicies(docs).join("\n")).toMatch(word);
  });

  it("AC-9: no file under deploy/ holds a private address or a Secret's value", async () => {
    const { checkDeployFile } = await load();
    const files = readdirSync(deployDir, { recursive: true, encoding: "utf8" }).filter((file) =>
      statSync(join(deployDir, file)).isFile(),
    );
    expect(files).toContain(join("k8s", "site.yaml"));
    expect(files.flatMap((file) => checkDeployFile(file, read(file)))).toEqual([]);
  });

  const policy = (cidr: string, except = "10.0.0.0/8") =>
    `kind: NetworkPolicy\nspec:\n  egress:\n    - to:\n        - ipBlock:\n            cidr: ${cidr}\n            except: [${except}]\n`;
  const secret = (field: string) =>
    `kind: Namespace\n---\nkind: Secret\n${field}:\n  KEY: made-up\n`;

  it.each([
    ...[
      "0.1.2.3",
      "10.1.2.3",
      "100.64.1.2",
      "127.0.0.1",
      "169.254.1.2",
      "172.31.0.9",
      "192.168.1.20",
    ].map((address) => ["README.md", `ssh to ${address}.`]),
    ["site.yaml", "env:\n  - value: http://192.168.1.20:3000\n"],
    ["network-policies.yaml", policy("10.1.2.3/32")],
    ["secret.yaml", secret("data")],
    ["secret.yaml", secret("stringData")],
  ])("AC-9: bad text in %s is reported: %j", async (path, text) => {
    expect((await load()).checkDeployFile(path, text)).not.toEqual([]);
  });

  it.each([
    ["README.md", "Node 26.1.0, Traefik 10.17.0. Public: 203.0.113.7, 172.32.0.1 and 1.1.1.1."],
    ["network-policies.yaml", policy("0.0.0.0/0", "10.0.0.0/8, 192.168.0.0/16")],
    ["secret.yaml", "kind: Secret\nmetadata:\n  name: food-truck-map\n"],
  ])("AC-9: good text in %s passes: %j", async (path, text) => {
    expect((await load()).checkDeployFile(path, text)).toEqual([]);
  });
});
