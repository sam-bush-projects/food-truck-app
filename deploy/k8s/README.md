# Running the site on the cluster

The site runs at https://trucks.samuelbush.me: visitor → Cloudflare → tunnel → Traefik → one pod, with its database on one volume. Spec: [`docs/specs/deploy.md`](../../docs/specs/deploy.md). "Computer" means one with `kubectl` pointed at the cluster. Run its commands from the repository root, on the latest `main`.

**Warning:** `kubectl delete -k deploy/k8s`, or deleting the namespace or the volume claim, deletes all the site's data. To take the site offline, use `kubectl -n food-truck-map scale deploy/food-truck-map --replicas=0`.

## Set up, in this order

### 1. Namespace (Computer)

```bash
kubectl apply -f deploy/k8s/namespace.yaml
kubectl get storageclass
```

One class must be marked `(default)`, on local disk or block storage. SQLite's locking is unsafe on NFS. With no default, stop here: the volume claim would stay `Pending`.

### 2. Mail key (Phone or computer)

In Resend, create an API key with the permission "Sending access", limited to the domain `alerts.samuelbush.me` (already verified). Resend shows it once.

### 3. Secret (Computer)

Make a file that only you can read, outside the repository, and open it.

```bash
install -m 600 /dev/null "$HOME/food-truck-map.env"
nano "$HOME/food-truck-map.env"
```

It holds these five lines, with no quotes around the values. `HASH_KEY` is the output of `openssl rand -hex 32`; `ADMIN_EMAIL` is the address you sign in with. `CONTACT_EMAIL` is shown to everyone on the privacy page, and must be an address you read.

```ini
SMTP_URL=smtps://resend:<API key>@smtp.resend.com:465
MAIL_FROM=Food Truck Map <trucks@alerts.samuelbush.me>
HASH_KEY=<random value>
ADMIN_EMAIL=<your address>
CONTACT_EMAIL=<public address>
```

Create the Secret with the command below, then delete the file or keep it somewhere safe. To change a value later, run it again, then restart the site with the command in step 6.

```bash
kubectl create secret generic food-truck-map -n food-truck-map \
  --from-env-file="$HOME/food-truck-map.env" --dry-run=client -o yaml | kubectl apply -f -
```

### 4. Apply (Computer)

First check the labels that the network policies name. Each command must list a running pod; if one doesn't, stop here: the site would be cut off.

```bash
kubectl -n traefik get pods -l app.kubernetes.io/name=traefik
kubectl -n kube-system get pods -l k8s-app=kube-dns
```

Then apply:

```bash
kubectl apply -k deploy/k8s
kubectl -n food-truck-map rollout status deploy/food-truck-map
```

If it doesn't finish, run `kubectl -n food-truck-map get pods,pvc`, then `kubectl -n food-truck-map logs deploy/food-truck-map`. A refused start names the setting.

Then check that the cluster enforces the policies, from a pod they must block. It must print `blocked` with `TimeoutError` or `ECONNREFUSED`; with `ENOTFOUND` or `EAI_AGAIN` the test proved nothing. If it prints `OPEN`, skip step 5: any pod could pose as any visitor.

```bash
IMAGE=$(kubectl -n food-truck-map get deploy food-truck-map -o jsonpath='{.spec.template.spec.containers[0].image}')
kubectl -n default run policy-check --rm -i --restart=Never --image="$IMAGE" --command -- node -e 'setTimeout(() =>
  fetch("http://food-truck-map.food-truck-map/healthz", { signal: AbortSignal.timeout(5000) })
    .then(() => console.log("OPEN"), (error) => console.log("blocked", error.cause?.code ?? error.name)), 10000)'
```

### 5. Public address (Phone or computer)

Do this last, so that the address never shows an error page. In the Cloudflare dashboard: Networking → Tunnels → the tunnel that serves `samuelbush.me` → Routes → Add route → Published application. Enter the subdomain `trucks`, the domain `samuelbush.me`, and the same Service URL as the `samuelbush.me` route. Cloudflare creates the DNS record; keep it proxied. Bot Fight Mode is off and must stay off: it challenges the uptime check.

### 6. Check the site (AC-10)

Invite no truck owner before the backups work too ([Backups](#backups)).

1. On a phone, with Wi-Fi off, open https://trucks.samuelbush.me. The map shows streets.
2. Ask for a sign-in link with your `ADMIN_EMAIL` address. The email arrives, and its link signs you in.
3. Sign up a test truck, and approve it at https://trucks.samuelbush.me/approvals.
4. Post a stop that starts now, and check in.
5. On the computer, run the command below. On the phone, the stop must still be there; end it afterwards, as it is public.

```bash
kubectl -n food-truck-map rollout restart deploy/food-truck-map
```

### 7. Uptime check (Phone or computer)

In a free UptimeRobot account, add an HTTP(s) monitor for `https://trucks.samuelbush.me/healthz`, every 5 minutes, with the email alert on.

Then check it (AC-11), on the computer: take the site down, wait for the email that says so (within 15 minutes), then bring it back. Another email must say it is up. Record the results of AC-10 and AC-11 in the spec, under "Live procedure results".

```bash
kubectl -n food-truck-map scale deploy/food-truck-map --replicas=0
# After the first email:
kubectl -n food-truck-map scale deploy/food-truck-map --replicas=1
```

## Backups

An hourly job copies the database, without sessions, sign-in links and reports, to a private bucket. It fails until this is set up; the site runs without it.

1. **Bucket (Phone or computer).** In the Cloudflare dashboard, under R2 object storage, create a bucket with no public access. In its Settings, add a rule for all files under "Object Lifecycle Rules" (delete after 28 days) and under "Bucket lock rules" (14 days).
2. **Key.** Create an R2 API token with "Object Read & Write", for this bucket only. Cloudflare shows its two keys and the endpoint once.
3. **Alert.** In a free Healthchecks.io account, add a check with a period and a grace time of 1 hour each, and its email alert on.
4. **Secret (Computer).** As in [step 3](#3-secret-computer), fill `$HOME/food-truck-map-backup.env` with these lines. Then create the Secret, and run the job once.

```ini
RCLONE_CONFIG_R2_ENDPOINT=https://<account id>.r2.cloudflarestorage.com
RCLONE_CONFIG_R2_ACCESS_KEY_ID=<access key id>
RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=<secret access key>
BACKUP_BUCKET=<bucket name>
BACKUP_PING_URL=<the check's ping URL>
```

```bash
kubectl create secret generic food-truck-map-backup -n food-truck-map \
  --from-env-file="$HOME/food-truck-map-backup.env" --dry-run=client -o yaml | kubectl apply -f -
kubectl -n food-truck-map create job --from=cronjob/food-truck-map-backup backup-now
```

Within a minute the bucket holds a file and the check is green. If not, `kubectl -n food-truck-map logs job/backup-now` names the step that failed. To run it again, first `kubectl -n food-truck-map delete job backup-now`.

### Restore drill (Computer, AC-15)

Download the newest file from the bucket, as `$HOME/restore.db`. These commands copy it beside the live database and count both. The numbers must match, unless an owner changed something since.

```bash
in_site() { kubectl -n food-truck-map exec -i deploy/food-truck-map -- "$@"; }
COUNT='for (const file of ["restore", "food-truck-map"]) console.log(file, new (require("node:sqlite").DatabaseSync)(`/data/${file}.db`)
  .prepare("SELECT (SELECT count(*) FROM accounts) AS accounts, (SELECT count(*) FROM trucks) AS trucks, (SELECT count(*) FROM stops) AS stops").get())'
in_site sh -c 'cat > /data/restore.db' < "$HOME/restore.db"
in_site node -e "$COUNT"
```

Then remove the copy with `in_site sh -c 'rm -f /data/restore.db*'`. To check the alert, set the check's period and grace time to 1 minute: an email must come within 10 minutes. Set both back, and record the results in the spec.

**A real restore** replaces the live data and signs everyone out. It works when the live database is damaged or the site's pod can't start, but not if its image can't be pulled. Every change since the backup is lost: new accounts and stops, approvals and refusals, and cancelled or ended stops, which can show again. Until it is done, apply nothing else: that would start the site in the middle. First download the newest good file as `$HOME/restore.db`. Run all the steps in the same terminal, and go on only if a step worked.

1. Take the site offline, and start a pod that holds only the volume.

```bash
in_ns() { kubectl -n food-truck-map "$@"; }
in_restore() { in_ns exec -i restore -- "$@"; }
IMAGE=$(in_ns get deploy food-truck-map -o jsonpath='{.spec.template.spec.containers[0].image}')
in_ns scale deploy/food-truck-map --replicas=0 &&
  in_ns wait --for=delete pod -l app.kubernetes.io/component=site --timeout=120s &&
  in_ns apply -f - <<END && in_ns wait --for=condition=Ready pod/restore --timeout=120s
apiVersion: v1
kind: Pod
metadata: { name: restore, labels: { app.kubernetes.io/name: food-truck-map, app.kubernetes.io/component: restore } }
spec:
  automountServiceAccountToken: false
  terminationGracePeriodSeconds: 0
  securityContext: { runAsNonRoot: true, runAsUser: 1000, runAsGroup: 1000, fsGroup: 1000, seccompProfile: { type: RuntimeDefault } }
  containers:
    - name: restore
      image: $IMAGE
      command: [sleep, infinity]
      securityContext: { allowPrivilegeEscalation: false, capabilities: { drop: [ALL] } }
      volumeMounts: [{ name: data, mountPath: /data }]
  volumes: [{ name: data, persistentVolumeClaim: { claimName: food-truck-map } }]
END
```

2. Copy the backup in and check it. This must print `ok` and the number of accounts you expect, then each account that the backup has and the old data doesn't.

```bash
CHECK='const { DatabaseSync } = require("node:sqlite"), src = "/app/packages/web/src/";
const open = (name) => new DatabaseSync(`/data/${name}.db`, { readOnly: true });
const accounts = (db) => db.prepare("SELECT id, email FROM accounts").all();
(async () => {
  const copy = open("restore"), restored = accounts(copy);
  console.log(copy.prepare("PRAGMA integrity_check").get().integrity_check, restored.length, "accounts");
  copy.close();
  const old = new Set(accounts(open("food-truck-map")).map(({ id }) => id));
  const gone = restored.filter(({ id }) => !old.has(id));
  console.log("Not in the old data:", gone);
  if (process.argv[1] !== "delete") return;
  const db = (await import(src + "db.ts")).openDatabase("/data/restore.db");
  const { deleteAccount } = await import(src + "auth/account.ts");
  for (const { id } of gone) deleteAccount(db, id, Date.now());
  db.close();
  console.log("Deleted:", gone.length);
})()'
in_restore sh -c 'rm -f /data/restore.db*; cat > /data/restore.db' < "$HOME/restore.db" && in_restore node -e "$CHECK"
```

3. Those accounts were deleted by their owners since the backup, so delete them from it too. Skip this if the old data was damaged or emptied: then the list is wrong, or step 2 ended in an error after the `ok` line. Deleted accounts then come back, so tell the restored owners that anyone who deleted theirs must do it again.

```bash
in_restore node -e "$CHECK" delete
```

4. Put the backup in place, and the site online. The old data stays in `/data/before-restore.db`. To give up instead, run only the last line, then step 5.

```bash
in_restore sh -ec 'cd /data; test -s restore.db; test ! -s restore.db-wal; test ! -e before-restore.db
  for end in "" -wal -shm; do if test -e "food-truck-map.db$end"; then mv "food-truck-map.db$end" "before-restore.db$end"; fi; done
  mv restore.db food-truck-map.db' &&
  in_ns delete pod restore --ignore-not-found && in_ns scale deploy/food-truck-map --replicas=1 && in_ns rollout status deploy/food-truck-map
```

5. Open the site, check a truck, and check that no stop shows that had ended. The old data still has sessions, reports and deleted accounts, so delete it within a day:

```bash
in_ns exec deploy/food-truck-map -- sh -c 'rm -f /data/before-restore.db* /data/restore.db*'
```

## New version and rollback (Computer)

By hand until slice 5 of the spec adds releases: through a pull request, change the image tag in `site.yaml` and `backup.yaml` to a commit whose `release` workflow run on `main` is green. After the merge, apply it on the computer, as in [step 4](#4-apply-computer). After slice 5, applying these files by hand can put an older image back. To roll back, run `kubectl -n food-truck-map rollout undo deploy/food-truck-map`, then put the old tag in both files too, or the next apply brings the bad version back.
