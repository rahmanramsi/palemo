import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./files";

type Service = Record<string, any>;
type Limits = { capabilities?: string[]; writableRoot?: true; network?: "none" };

const composeFile = "compose.production.yaml";
const digest = /@sha256:[0-9a-f]{64}$/;
const problems: string[] = [];

const serviceKeys = new Set([
  "build",
  "cap_add",
  "cap_drop",
  "command",
  "configs",
  "depends_on",
  "entrypoint",
  "environment",
  "expose",
  "healthcheck",
  "image",
  "logging",
  "mem_limit",
  "network_mode",
  "networks",
  "pids_limit",
  "read_only",
  "restart",
  "security_opt",
  "shm_size",
  "stop_grace_period",
  "tmpfs",
  "user",
  "volumes",
]);
const buildKeys = new Set(["context", "dockerfile", "provenance", "target"]);
const reviewed: Record<string, Limits> = {
  postgres: { capabilities: ["CHOWN", "DAC_OVERRIDE", "FOWNER", "SETGID", "SETUID"] },
  seaweedfs: { writableRoot: true },
  "object-store-certificate": { capabilities: ["CHOWN"], network: "none" },
};
const rootStages = new Set(["database"]);

function compose(): any {
  const run = spawnSync(
    join(root, ".bin/docker-compose"),
    [
      "-p",
      "palemo",
      "-f",
      composeFile,
      "--env-file",
      "production.env.example",
      "--profile",
      "*",
      "config",
      "--format",
      "json",
    ],
    { cwd: root, encoding: "utf8" },
  );
  if (run.status !== 0) throw new Error(`docker-compose config: ${run.stderr || run.error}`);
  return JSON.parse(run.stdout);
}

const sameList = (value: unknown, wanted: string[]) =>
  Array.isArray(value) && [...value].sort().join() === [...wanted].sort().join();

function checkService(name: string, service: Service) {
  const say = (text: string) => problems.push(`${composeFile}: ${name}: ${text}`);
  const limits = reviewed[name] ?? {};
  for (const [key, value] of Object.entries(service))
    if (!serviceKeys.has(key) && value !== null) say(`kunci ${key} tidak diizinkan`);
  if (!sameList(service["cap_drop"], ["ALL"])) say("cap_drop harus [ALL]");
  if (!sameList(service["cap_add"] ?? [], limits.capabilities ?? []))
    say(`cap_add harus persis [${(limits.capabilities ?? []).join(", ")}]`);
  if (!sameList(service["security_opt"], ["no-new-privileges:true"]))
    say("security_opt harus persis [no-new-privileges:true]");
  if (service["read_only"] !== true && !limits.writableRoot) say("read_only harus true");
  if (!(Number(service["pids_limit"]) > 0)) say("pids_limit wajib");
  if (!(Number(service["mem_limit"]) > 0)) say("mem_limit wajib");
  if (/^(0+|root)(:|$)/.test(String(service["user"] ?? ""))) say("user tidak boleh root");
  if (service["build"]) {
    if (service["user"]) say("user image ditetapkan di Dockerfile, bukan di Compose");
    if (service["image"]) say("image dan build tidak boleh dipakai bersama");
    for (const key of Object.keys(service["build"]))
      if (!buildKeys.has(key)) say(`build.${key} tidak diizinkan`);
    if (service["build"].context !== root) say("build.context harus root repo");
    if (service["build"].dockerfile !== "Dockerfile") say("build.dockerfile harus Dockerfile");
    if (!service["build"].target) say("build.target wajib");
  } else {
    if (!digest.test(service["image"] ?? "")) say("image harus dipin ke digest sha256");
    if (!service["user"]) say("user wajib untuk image dari luar");
  }
  if (limits.network === "none") {
    if (service["network_mode"] !== "none") say("network_mode harus none");
  } else {
    if (service["network_mode"]) say("network_mode tidak diizinkan");
    if (!sameList(Object.keys(service["networks"] ?? {}), ["data"]))
      say("hanya jaringan data yang diizinkan");
  }
  for (const mount of service["volumes"] ?? [])
    if (mount.type !== "volume" || !mount.source)
      say(`mount ${mount.type} ${mount.source ?? ""} tidak diizinkan; pakai volume bernama`);
}

function checkCompose() {
  const config = compose();
  const services = Object.entries(config.services as Record<string, Service>);
  for (const [name, service] of services) checkService(name, service);
  for (const name of Object.keys(reviewed))
    if (!config.services[name]) problems.push(`${composeFile}: ${name}: layanan tidak ditemukan`);
  if (config.services.palemo?.environment?.APP_ENV !== "production")
    problems.push(`${composeFile}: palemo: APP_ENV harus production`);
  for (const [name, network] of Object.entries<any>(config.networks ?? {}))
    if (network.internal !== true || network.external)
      problems.push(`${composeFile}: jaringan ${name} harus internal dan bukan external`);
  for (const [name, volume] of Object.entries<any>(config.volumes ?? {}))
    if (volume.external || volume.driver || volume.driver_opts)
      problems.push(`${composeFile}: volume ${name} harus volume lokal biasa`);
  for (const [name, entry] of Object.entries<any>(config.configs ?? {}))
    if (entry.file || entry.external)
      problems.push(`${composeFile}: config ${name} harus ditulis di berkas Compose`);
  if (config.secrets) problems.push(`${composeFile}: secrets belum ditinjau`);
  console.log(`${services.length} layanan diperiksa`);
}

function checkDockerfile() {
  const source = readFileSync(join(root, "Dockerfile"), "utf8");
  const say = (text: string) => problems.push(`Dockerfile: ${text}`);
  const lines = source
    .replace(/\\\r?\n/g, " ")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const users = new Map<string, string | undefined>();
  let stage = "";
  if (/devlogin/i.test(source)) say("login dev tidak boleh ada di image production");
  for (const line of lines) {
    const word = line.split(/\s+/)[0]!.toUpperCase();
    if (word === "FROM") {
      const [image, , alias] = line
        .split(/\s+/)
        .slice(1)
        .filter((part) => !part.startsWith("--"));
      if (!users.has(image!) && !digest.test(image!)) say(`${image} harus dipin ke digest sha256`);
      stage = alias ?? image!;
      users.set(stage, users.get(image!));
    } else if (word === "USER") {
      users.set(stage, line.split(/\s+/)[1]);
    } else if (word === "ADD") {
      say("ADD tidak diizinkan; pakai COPY");
    } else if (line.startsWith("#")) {
      say("komentar dan direktif parser tidak diizinkan");
    }
    for (const [, from] of line.matchAll(/(?:--|[,=])from=([^\s,]+)/g))
      if (!users.has(from!)) say(`from=${from} bukan tahap di Dockerfile`);
  }
  const build = new Set(
    [...readFileSync(join(root, composeFile), "utf8").matchAll(/^\s+target: ([\w-]+)$/gm)].map(
      (match) => match[1]!,
    ),
  );
  for (const target of build) {
    if (!users.has(target)) say(`tahap ${target} tidak ditemukan`);
    else if (!rootStages.has(target) && !/^[1-9]\d*(:[1-9]\d*)?$/.test(users.get(target) ?? ""))
      say(`tahap ${target} harus memakai USER numerik bukan root`);
  }
  console.log(`${users.size} tahap diperiksa`);
}

function listImages() {
  const images = new Map<string, string>();
  for (const [name, service] of Object.entries<Service>(compose().services)) {
    const target = service["build"]?.target;
    const scope = `image-${target ?? name}`;
    if (!images.has(scope))
      images.set(scope, target ? `build:${name} docker` : `${service["image"]} remote`);
  }
  for (const [scope, image] of images) console.log(`${scope} ${image}`);
}

const modes: Record<string, () => void> = {
  compose: checkCompose,
  dockerfile: checkDockerfile,
  images: listImages,
};
const mode = modes[process.argv[2] ?? ""];
if (!mode) {
  console.error("usage: hardening.ts compose|dockerfile|images");
  process.exit(2);
}
mode();
for (const problem of problems) console.error(problem);
process.exit(problems.length > 0 ? 1 : 0);
