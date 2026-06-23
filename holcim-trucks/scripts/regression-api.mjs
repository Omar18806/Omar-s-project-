import fs from "node:fs";
import path from "node:path";

const BASE_URL = (process.env.FLOWGATE_BASE_URL || process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const PASSWORD = process.env.FLOWGATE_REGRESSION_PASSWORD || "password123";
const COOKIE_SPLIT_RE = /^\s*[^=;,]+=/;

const USERS = {
  porte: { email: "porte@holcim.com", role: "AGENT_PORTE" },
  logistique: { email: "logistique@holcim.com", role: "AGENT_LOGISTIQUE" },
  expedition: { email: "expedition@holcim.com", role: "AGENT_EXPEDITION" },
  admin: { email: "admin@holcim.com", role: "ADMIN" },
};

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }

  addFromHeaders(headers) {
    const cookies = getSetCookieHeaders(headers);
    for (const cookie of cookies) {
      const pair = cookie.split(";")[0];
      const separator = pair.indexOf("=");
      if (separator === -1) continue;
      const name = pair.slice(0, separator).trim();
      const value = pair.slice(separator + 1).trim();
      if (name) this.cookies.set(name, value);
    }
  }

  header() {
    return Array.from(this.cookies.entries())
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }

  hasSessionCookie() {
    return Array.from(this.cookies.keys()).some((name) => name.endsWith("next-auth.session-token"));
  }
}

class ApiSession {
  constructor(name, jar) {
    this.name = name;
    this.jar = jar;
  }

  get(pathname, expectedStatus = 200, label) {
    return this.request("GET", pathname, { expectedStatus, label });
  }

  post(pathname, body, expectedStatus = 200, label) {
    return this.request("POST", pathname, { body, expectedStatus, label });
  }

  put(pathname, body, expectedStatus = 200, label) {
    return this.request("PUT", pathname, { body, expectedStatus, label });
  }

  patch(pathname, body, expectedStatus = 200, label) {
    return this.request("PATCH", pathname, { body, expectedStatus, label });
  }

  delete(pathname, expectedStatus = 200, label) {
    return this.request("DELETE", pathname, { expectedStatus, label });
  }

  async request(method, pathname, options = {}) {
    const headers = {};
    const cookieHeader = this.jar.header();
    if (cookieHeader) headers.Cookie = cookieHeader;

    let body;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    const result = await fetchWithJar(this.jar, method, pathname, { headers, body });
    assertStatus(result.status, options.expectedStatus || 200, options.label || `${method} ${pathname}`, result.data);
    return result.data;
  }
}

function getSetCookieHeaders(headers) {
  if (typeof headers.getSetCookie === "function") {
    const values = headers.getSetCookie();
    if (values.length > 0) return values;
  }

  const combined = headers.get("set-cookie");
  if (!combined) return [];
  return splitSetCookieHeader(combined);
}

function splitSetCookieHeader(value) {
  const cookies = [];
  let start = 0;

  for (let i = 0; i < value.length; i += 1) {
    if (value[i] !== ",") continue;
    if (COOKIE_SPLIT_RE.test(value.slice(i + 1))) {
      cookies.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }

  cookies.push(value.slice(start).trim());
  return cookies.filter(Boolean);
}

async function fetchWithJar(jar, method, pathname, options = {}) {
  const response = await fetch(new URL(pathname, BASE_URL), {
    method,
    headers: options.headers,
    body: options.body,
    redirect: "manual",
  });

  jar.addFromHeaders(response.headers);
  return {
    status: response.status,
    data: await parseBody(response),
  };
}

async function parseBody(response) {
  const text = await response.text();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function assertStatus(actual, expected, label, data) {
  const expectedStatuses = Array.isArray(expected) ? expected : [expected];
  if (expectedStatuses.includes(actual)) return;

  throw new Error(`${label} expected HTTP ${expectedStatuses.join("/")}, got ${actual}: ${formatData(data)}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function formatData(data) {
  const text = typeof data === "string" ? data : JSON.stringify(data);
  if (!text) return "<empty response>";
  return text.length > 800 ? `${text.slice(0, 800)}...` : text;
}

async function login(name, user) {
  const jar = new CookieJar();
  const csrf = await fetchWithJar(jar, "GET", "/api/auth/csrf");
  assertStatus(csrf.status, 200, `${name} csrf`, csrf.data);
  assert(csrf.data?.csrfToken, `${name} csrf token missing`);

  const form = new URLSearchParams({
    csrfToken: csrf.data.csrfToken,
    email: user.email,
    password: PASSWORD,
    redirect: "false",
    callbackUrl: BASE_URL,
    json: "true",
  });

  const cookieHeader = jar.header();
  const signIn = await fetchWithJar(jar, "POST", "/api/auth/callback/credentials?json=true", {
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    },
    body: form,
  });

  assertStatus(signIn.status, 200, `${name} login`, signIn.data);
  assert(jar.hasSessionCookie(), `${name} login did not set a session cookie`);

  const session = new ApiSession(name, jar);
  const sessionData = await session.get("/api/auth/session", 200, `${name} session`);
  assert(sessionData?.user?.role === user.role, `${name} role mismatch: ${formatData(sessionData)}`);
  return session;
}

async function check(label, fn) {
  process.stdout.write(`${label} ... `);
  try {
    const result = await fn();
    console.log("ok");
    return result;
  } catch (error) {
    console.log("failed");
    throw new Error(`${label}: ${error.message}`);
  }
}

function expectRecentTimestamp(value, afterMs, label) {
  const time = Date.parse(value);
  assert(Number.isFinite(time), `${label} is not a valid timestamp: ${value}`);
  assert(time >= afterMs - 10_000, `${label} was not server generated: ${value}`);
  return time;
}

function standardTruckPayload(stamp, overrides = {}) {
  return {
    matricule: `REG-${stamp}`,
    clientId: "predefined-0",
    productType: "CPJ 55",
    quantity: 10,
    loadingType: "sac",
    quality: "CPJ_55",
    bonDeLogon: `BC-${stamp}`,
    ...overrides,
  };
}

function vracTruckPayload(stamp, overrides = {}) {
  return {
    matricule: `VRAC-${stamp}`,
    transporteur: "Regression Transport",
    nomConducteur: "Regression Driver",
    arrivalTime: new Date().toISOString(),
    status: "EN_ATTENTE",
    codeVAS: "55",
    ...overrides,
  };
}

function loadEnvFile() {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

async function forceCleanupByMatricule(matricules) {
  loadEnvFile();
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();

  try {
    const trucks = await prisma.truck.findMany({
      where: { matricule: { in: matricules } },
      select: { id: true, matricule: true },
    });

    if (trucks.length === 0) return;

    const ids = trucks.map((truck) => truck.id);
    await prisma.historyLog.updateMany({ where: { truckId: { in: ids } }, data: { truckId: null } });
    await prisma.truck.deleteMany({ where: { id: { in: ids } } });
    console.warn(`Force-cleaned regression trucks: ${trucks.map((truck) => truck.matricule).join(", ")}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  if (typeof fetch !== "function") {
    throw new Error("This script requires Node.js with global fetch support.");
  }

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const standardMatricule = `REG-${stamp}`;
  const vracMatricule = `VRAC-${stamp}`;
  const generatedMatricules = [standardMatricule, vracMatricule];
  let standardTruckId = null;
  let vracTruckId = null;
  let sessions = null;

  console.log(`Running FlowGate API regression checks against ${BASE_URL}`);

  try {
    sessions = await check("authenticate seeded roles", async () => ({
      porte: await login("porte", USERS.porte),
      logistique: await login("logistique", USERS.logistique),
      expedition: await login("expedition", USERS.expedition),
      admin: await login("admin", USERS.admin),
    }));

    const fakeArrival = "2001-01-01T00:00:00.000Z";
    const createStartedAt = Date.now();
    const standardTruck = await check("porte registers standard truck with server arrival time", async () => {
      const truck = await sessions.porte.post(
        "/api/trucks",
        standardTruckPayload(stamp, { arrivalTime: fakeArrival }),
        201,
        "create standard truck"
      );

      standardTruckId = truck.id;
      assert(truck.status === "EN_ATTENTE", `unexpected standard status ${truck.status}`);
      assert(truck.arrivalTime !== fakeArrival, "standard arrivalTime accepted client timestamp");
      expectRecentTimestamp(truck.arrivalTime, createStartedAt, "standard arrivalTime");
      return truck;
    });

    await check("logistique cannot create standard truck", async () => {
      await sessions.logistique.post(
        "/api/trucks",
        standardTruckPayload(`${stamp}-forbidden`),
        403,
        "logistique create standard truck"
      );
    });

    await check("direct access authorization through PATCH is rejected", async () => {
      await sessions.expedition.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "ACCES_AUTORISE" },
        400,
        "direct ACCES_AUTORISE patch"
      );
    });

    await check("invalid standard status jump is rejected", async () => {
      await sessions.expedition.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "EN_CHARGEMENT" },
        422,
        "invalid EN_ATTENTE to EN_CHARGEMENT jump"
      );
    });

    await check("server-managed timestamp PATCH is rejected", async () => {
      await sessions.logistique.patch(
        `/api/trucks/${standardTruck.id}`,
        { arrivalTime: fakeArrival },
        400,
        "arrivalTime patch"
      );
    });

    await check("unknown PATCH field is rejected", async () => {
      await sessions.logistique.patch(
        `/api/trucks/${standardTruck.id}`,
        { remarks: "Regression", unexpectedField: true },
        400,
        "unknown field patch"
      );
    });

    await check("expedition opens gate", async () => {
      const truck = await sessions.expedition.post(
        `/api/trucks/${standardTruck.id}/open-gate`,
        {},
        200,
        "open gate"
      );
      assert(truck.status === "ACCES_AUTORISE", `unexpected gate status ${truck.status}`);
      assert(truck.gateOpenedAt, "gateOpenedAt missing");
    });

    await check("porte confirms factory entry", async () => {
      const result = await sessions.porte.post(
        `/api/trucks/${standardTruck.id}/factory-entry`,
        {},
        200,
        "factory entry"
      );
      assert(result.success === true, `factory entry failed: ${formatData(result)}`);
      assert(result.factoryEntryTime, "factoryEntryTime missing");
    });

    await check("logistique validates and edits order", async () => {
      const truck = await sessions.logistique.patch(
        `/api/trucks/${standardTruck.id}`,
        {
          status: "VALIDE_LOGISTIQUE",
          remarks: "Regression validation",
          productType: "CPJ 55",
          quantity: 10,
          loadingType: "sac",
          quality: "CPJ_55",
          bonDeLogon: `BC-${stamp}-VAL`,
        },
        200,
        "logistics validation"
      );
      assert(truck.status === "VALIDE_LOGISTIQUE", `unexpected validation status ${truck.status}`);
    });

    await check("logistique blocks payment", async () => {
      const truck = await sessions.logistique.patch(
        `/api/trucks/${standardTruck.id}`,
        { paymentBlocked: true },
        200,
        "payment block"
      );
      assert(truck.paymentBlocked === true, "paymentBlocked was not set");
    });

    await check("payment block prevents loading start", async () => {
      await sessions.expedition.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "EN_CHARGEMENT" },
        423,
        "blocked loading start"
      );
    });

    await check("logistique unblocks payment", async () => {
      const truck = await sessions.logistique.patch(
        `/api/trucks/${standardTruck.id}`,
        { paymentBlocked: false },
        200,
        "payment unblock"
      );
      assert(truck.paymentBlocked === false, "paymentBlocked was not cleared");
    });

    await check("porte cannot start loading", async () => {
      await sessions.porte.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "EN_CHARGEMENT" },
        403,
        "porte start loading"
      );
    });

    await check("logistique cannot start loading", async () => {
      await sessions.logistique.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "EN_CHARGEMENT" },
        403,
        "logistique start loading"
      );
    });

    let loadingStart = null;
    await check("expedition starts loading with server timestamp", async () => {
      const truck = await sessions.expedition.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "EN_CHARGEMENT" },
        200,
        "expedition start loading"
      );
      assert(truck.status === "EN_CHARGEMENT", `unexpected loading status ${truck.status}`);
      assert(truck.loadingStart, "loadingStart missing");
      loadingStart = truck.loadingStart;
    });

    await check("repeated loading start keeps original timestamp", async () => {
      const truck = await sessions.expedition.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "EN_CHARGEMENT" },
        200,
        "repeat start loading"
      );
      assert(truck.loadingStart === loadingStart, `loadingStart changed from ${loadingStart} to ${truck.loadingStart}`);
    });

    await check("logistique cannot end loading", async () => {
      await sessions.logistique.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "CHARGE" },
        403,
        "logistique end loading"
      );
    });

    let loadingEnd = null;
    await check("expedition ends loading with server timestamp", async () => {
      const truck = await sessions.expedition.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "CHARGE" },
        200,
        "expedition end loading"
      );
      assert(truck.status === "CHARGE", `unexpected charged status ${truck.status}`);
      assert(truck.loadingEnd, "loadingEnd missing");
      loadingEnd = truck.loadingEnd;
    });

    await check("repeated loading end keeps original timestamp", async () => {
      const truck = await sessions.expedition.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "CHARGE" },
        200,
        "repeat end loading"
      );
      assert(truck.loadingEnd === loadingEnd, `loadingEnd changed from ${loadingEnd} to ${truck.loadingEnd}`);
    });

    await check("expedition cannot finalize standard truck", async () => {
      await sessions.expedition.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "TERMINE" },
        403,
        "expedition finalize"
      );
    });

    await check("logistique finalizes standard truck", async () => {
      const truck = await sessions.logistique.patch(
        `/api/trucks/${standardTruck.id}`,
        { status: "TERMINE" },
        200,
        "logistique finalization"
      );
      assert(truck.status === "TERMINE", `unexpected finalized status ${truck.status}`);
    });

    await check("finished standard truck cannot be edited", async () => {
      await sessions.logistique.patch(
        `/api/trucks/${standardTruck.id}`,
        { remarks: "Should fail" },
        422,
        "finished truck edit"
      );
    });

    await check("admin deletes finished standard truck", async () => {
      await sessions.admin.delete(`/api/trucks/${standardTruck.id}`, 200, "delete standard truck");
      standardTruckId = null;
    });

    await check("expedition cannot create VRAC truck", async () => {
      await sessions.expedition.post(
        "/api/vrac/trucks",
        vracTruckPayload(`${stamp}-forbidden`),
        403,
        "expedition create vrac truck"
      );
    });

    const vracTruck = await check("porte registers VRAC truck", async () => {
      const truck = await sessions.porte.post(
        "/api/vrac/trucks",
        vracTruckPayload(stamp),
        201,
        "create vrac truck"
      );
      vracTruckId = truck.id;
      assert(truck.status === "EN_ATTENTE", `unexpected VRAC status ${truck.status}`);
      assert(truck.loadingType === "vrac", `unexpected VRAC loadingType ${truck.loadingType}`);
      return truck;
    });

    await check("shared PATCH rejects VRAC mutation", async () => {
      await sessions.logistique.patch(
        `/api/trucks/${vracTruck.id}`,
        { remarks: "Should use VRAC endpoints" },
        400,
        "shared vrac patch"
      );
    });

    await check("logistique authorizes VRAC truck", async () => {
      const truck = await sessions.logistique.put(
        `/api/vrac/trucks/${vracTruck.id}/authorize`,
        { codeVAS: "55", commentaire: "Regression authorization" },
        200,
        "authorize vrac truck"
      );
      assert(truck.status === "EN_CHARGEMENT", `unexpected authorized VRAC status ${truck.status}`);
      assert(truck.authorizationTime, "authorizationTime missing");
      assert(truck.loadingStartTime, "loadingStartTime missing");
    });

    await check("logistique completes VRAC truck", async () => {
      const truck = await sessions.logistique.put(
        `/api/vrac/trucks/${vracTruck.id}/complete`,
        {},
        200,
        "complete vrac truck"
      );
      assert(truck.status === "TERMINE", `unexpected completed VRAC status ${truck.status}`);
      assert(truck.loadingEndTime, "loadingEndTime missing");
      assert(truck.exitTime, "exitTime missing");
    });

    await check("admin deletes finished VRAC truck", async () => {
      await sessions.admin.delete(`/api/trucks/${vracTruck.id}`, 200, "delete vrac truck");
      vracTruckId = null;
    });

    console.log("FlowGate API regression checks passed.");
  } finally {
    const leftovers = [];
    if (standardTruckId) leftovers.push(standardMatricule);
    if (vracTruckId) leftovers.push(vracMatricule);

    if (leftovers.length > 0) {
      if (sessions?.admin) {
        for (const id of [standardTruckId, vracTruckId].filter(Boolean)) {
          try {
            await sessions.admin.delete(`/api/trucks/${id}`, [200, 400, 404], "best-effort api cleanup");
          } catch {
            // Force cleanup below only deletes rows with this run's unique matricules.
          }
        }
      }

      await forceCleanupByMatricule(leftovers);
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
