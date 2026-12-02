import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const PORT = Number(process.env.PORT || 3000);
const HOST = "127.0.0.1";
const PUBLIC_DIR = path.resolve("public");
const STORE_PATH = path.join(os.tmpdir(), "lifepilot-local-db.json");
const COOKIE_NAME = "lifepilot_session";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".md": "text/markdown; charset=utf-8",
};

function loadStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
      return {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        plans: Array.isArray(parsed.plans) ? parsed.plans : [],
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      };
    }
  } catch {
    // Ignore corrupted local cache and start clean
  }
  return { users: [], sessions: [], plans: [], tasks: [] };
}

function saveStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 64) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}

function readCookie(req, name) {
  const raw = req.headers?.cookie || "";
  for (const item of raw.split(";")) {
    const sep = item.indexOf("=");
    if (sep < 0) continue;
    if (item.slice(0, sep).trim() === name) return item.slice(sep + 1).trim();
  }
  return "";
}

const digestToken = (token) => createHash("sha256").update(token).digest("hex");

async function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  const derived = await scrypt(password, salt, 64);
  return { salt, hash: Buffer.from(derived).toString("hex") };
}

async function verifyPassword(password, salt, expectedHash) {
  const actual = await hashPassword(password, salt);
  const expected = Buffer.from(expectedHash, "hex");
  const candidate = Buffer.from(actual.hash, "hex");
  return expected.length === candidate.length && timingSafeEqual(expected, candidate);
}

function getAuthUser(req, store) {
  const token = readCookie(req, COOKIE_NAME);
  if (!token) return null;
  const tokenHash = digestToken(token);
  const now = Date.now();
  const session = store.sessions.find((s) => s.token_hash === tokenHash && s.expires_at > now);
  if (!session) return null;
  const user = store.users.find((u) => u.id === session.user_id);
  return user ? { id: user.id, email: user.email, display_name: user.display_name } : null;
}

function makeTasks(goal) {
  const g = String(goal || "").toLowerCase();
  if (g.includes("interview") || g.includes("software") || g.includes("sde") || g.includes("coding")) return [
    ["Set your target role and map the interview format", "Strategy", 35],
    ["Review arrays, strings, and hash maps; solve 3 focused problems", "Core skills", 90],
    ["Practice binary search and two-pointer patterns; explain complexity aloud", "Core skills", 100],
    ["Revise OOP, collections, SQL, and one system-design foundation", "Fundamentals", 90],
    ["Complete a timed coding mock and write down every mistake", "Mock interview", 100],
    ["Practice behavioral stories using situation, action, and result", "Communication", 60],
    ["Run a final mock, review weak spots, and prepare questions for the interviewer", "Final review", 100],
  ];
  if (g.includes("hackathon") || g.includes("demo day") || g.includes("competition")) return [
    ["Lock the problem statement, target user, and judging-track fit", "Strategy", 35],
    ["Build the single end-to-end workflow that proves the core idea", "Build", 100],
    ["Add input validation, useful empty states, and clear success/error feedback", "Reliability", 75],
    ["Test the main workflow from a fresh session and fix the top blockers", "QA", 90],
    ["Publish the source repository with a license and clear setup instructions", "Open source", 60],
    ["Record a concise demo showing the product working, not just slides", "Demo", 60],
    ["Verify every submission field, links, track eligibility, and final deadline", "Submission", 45],
  ];
  if (g.includes("exam") || g.includes("study") || g.includes("syllabus") || g.includes("semester")) return [
    ["List the syllabus, exam format, and marks distribution", "Strategy", 35],
    ["Study the highest-weight topic using active recall", "Learning", 90],
    ["Solve practice questions without looking at the notes", "Practice", 90],
    ["Review mistakes and create a short weak-topic list", "Review", 40],
    ["Study the next high-priority topic and explain it aloud", "Learning", 90],
    ["Take a timed mini-mock and analyse the result", "Mock test", 90],
    ["Revise the weak areas and prepare an exam-day checklist", "Final review", 60],
  ];
  if (g.includes("job") || g.includes("internship") || g.includes("resume") || g.includes("career")) return [
    ["Choose target roles and list the skills they repeatedly require", "Strategy", 40],
    ["Tailor your resume with measurable, truthful project evidence", "Resume", 75],
    ["Polish one portfolio project and verify its live demo and README", "Portfolio", 90],
    ["Apply to a small batch of relevant roles and track each application", "Applications", 60],
    ["Send concise, personalised outreach to relevant employees or alumni", "Networking", 45],
    ["Practice one technical mock and one behavioural story", "Interview prep", 90],
    ["Review response rates and plan the next application batch", "Review", 35],
  ];
  if (g.includes("project") || g.includes("website") || g.includes("app") || g.includes("launch") || g.includes("product")) return [
    ["Define the target user, core problem, and one measurable success metric", "Product", 35],
    ["Build the primary user journey end to end", "Build", 100],
    ["Add validation, loading states, and clear error handling", "Reliability", 75],
    ["Test the journey on desktop and mobile; fix the highest-impact bugs", "QA", 75],
    ["Write a clear README with setup, features, limitations, and screenshots", "Documentation", 45],
    ["Deploy the project and test the public link in a fresh browser session", "Release", 60],
    ["Collect feedback and prioritise the next three improvements", "Iteration", 35],
  ];
  return [
    ["Define what success looks like and list your constraints", "Strategy", 35],
    ["Break the goal into the three most important milestones", "Planning", 45],
    ["Complete the first focused work session", "Deep work", 60],
    ["Review progress and remove the biggest blocker", "Review", 30],
    ["Complete the next milestone and capture what you learned", "Execution", 60],
    ["Test your progress against the original goal", "Validation", 45],
    ["Review the outcome and create your next-step plan", "Reflection", 35],
  ];
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  try {
    if (urlPath === "/api/auth") {
      const store = loadStore();
      if (req.method === "GET") {
        return sendJson(res, 200, { user: getAuthUser(req, store) });
      }
      if (req.method !== "POST") {
        return sendJson(res, 405, { error: "Method not allowed." });
      }
      const body = await readBody(req);
      const action = String(body.action || "");

      if (action === "signup") {
        const display_name = String(body.name || "").trim().slice(0, 80);
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        if (display_name.length < 2) return sendJson(res, 400, { error: "Enter your name (at least 2 characters)." });
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { error: "Enter a valid email address." });
        if (password.length < 10 || password.length > 128) return sendJson(res, 400, { error: "Use a password between 10 and 128 characters." });
        if (store.users.some((u) => u.email === email)) {
          return sendJson(res, 409, { error: "An account with that email already exists. Please log in." });
        }
        const { salt, hash } = await hashPassword(password);
        const user = { id: randomUUID(), email, display_name, password_salt: salt, password_hash: hash };
        store.users.push(user);

        const token = randomBytes(32).toString("base64url");
        const maxAge = 7 * 24 * 60 * 60;
        store.sessions.push({ token_hash: digestToken(token), user_id: user.id, expires_at: Date.now() + maxAge * 1000 });
        saveStore(store);

        res.setHeader("Set-Cookie", `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`);
        return sendJson(res, 201, { user: { id: user.id, email: user.email, display_name: user.display_name }, message: "Account created. Welcome to LifePilot." });
      }

      if (action === "login") {
        const email = String(body.email || "").trim().toLowerCase();
        const password = String(body.password || "");
        const user = store.users.find((u) => u.email === email);
        if (!user || !(await verifyPassword(password, user.password_salt, user.password_hash))) {
          return sendJson(res, 401, { error: "Email or password is incorrect." });
        }
        const token = randomBytes(32).toString("base64url");
        const maxAge = 7 * 24 * 60 * 60;
        store.sessions.push({ token_hash: digestToken(token), user_id: user.id, expires_at: Date.now() + maxAge * 1000 });
        saveStore(store);

        res.setHeader("Set-Cookie", `${COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`);
        return sendJson(res, 200, { user: { id: user.id, email: user.email, display_name: user.display_name }, message: "You're signed in." });
      }

      if (action === "logout") {
        const token = readCookie(req, COOKIE_NAME);
        if (token) {
          const hash = digestToken(token);
          store.sessions = store.sessions.filter((s) => s.token_hash !== hash);
          saveStore(store);
        }
        res.setHeader("Set-Cookie", `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
        return sendJson(res, 200, { user: null, message: "You've signed out." });
      }

      return sendJson(res, 400, { error: "Unknown authentication action." });
    }

    if (urlPath === "/api/plan") {
      const store = loadStore();
      const user = getAuthUser(req, store);
      if (!user) return sendJson(res, 401, { error: "Please log in to access your personal workspace." });

      if (req.method === "GET") {
        const parsedUrl = new URL(req.url || "/", `http://${HOST}:${PORT}`);
        const requestedPlanId = String(parsedUrl.searchParams.get("planId") || "").trim();
        const userPlans = store.plans.filter((p) => p.user_id === user.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
        const plan = requestedPlanId ? userPlans.find((p) => p.id === requestedPlanId) : userPlans[0];
        if (!plan) return sendJson(res, 200, { plan: null, tasks: [] });
        const tasks = store.tasks.filter((t) => t.plan_id === plan.id).sort((a, b) => a.day_index - b.day_index);
        return sendJson(res, 200, { plan, tasks });
      }

      if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed." });
      const body = await readBody(req);
      const goal = String(body.goal || "").trim();
      const startDate = String(body.startDate || "");
      if (goal.length < 8) return sendJson(res, 400, { error: "Tell me a little more about the goal (at least 8 characters)." });
      if (goal.length > 600) return sendJson(res, 400, { error: "Please keep the goal under 600 characters." });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return sendJson(res, 400, { error: "Please choose a valid calendar date." });

      const plan = { id: randomUUID(), user_id: user.id, goal, start_date: startDate, created_at: new Date().toISOString() };
      store.plans.push(plan);
      const tasks = makeTasks(goal).map(([title, category, duration_minutes], index) => {
        const task = {
          id: randomUUID(),
          plan_id: plan.id,
          title,
          day_index: index + 1,
          category,
          duration_minutes,
          status: "pending",
          created_at: new Date().toISOString(),
        };
        store.tasks.push(task);
        return task;
      });
      saveStore(store);
      return sendJson(res, 201, { plan, tasks, message: "Your plan is ready for review. No tasks have been approved or executed." });
    }

    if (urlPath === "/api/task") {
      if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed." });
      const store = loadStore();
      const user = getAuthUser(req, store);
      if (!user) return sendJson(res, 401, { error: "Please log in to update your workspace." });

      const body = await readBody(req);
      const taskId = String(body.taskId || "").trim();
      const action = String(body.action || "").trim();
      if (!["approve_all", "complete", "reopen"].includes(action)) return sendJson(res, 400, { error: "Unknown action." });

      if (action === "approve_all") {
        const requestedPlanId = String(body.planId || "").trim();
        const userPlans = store.plans.filter((p) => p.user_id === user.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
        const targetPlan = requestedPlanId ? userPlans.find((p) => p.id === requestedPlanId) : userPlans[0];
        if (!targetPlan) return sendJson(res, 404, { error: "That roadmap was not found in your workspace." });
        const planId = targetPlan.id;
        let approvedCount = 0;
        store.tasks.forEach((t) => {
          if (t.plan_id === planId && t.status === "pending") {
            t.status = "approved";
            approvedCount += 1;
          }
        });
        saveStore(store);
        const tasks = store.tasks.filter((t) => t.plan_id === planId).sort((a, b) => a.day_index - b.day_index);
        return sendJson(res, 200, { tasks, approvedCount, message: "Plan approved. You can now mark actions complete as you do them." });
      }

      const task = store.tasks.find((t) => t.id === taskId);
      const plan = task ? store.plans.find((p) => p.id === task.plan_id && p.user_id === user.id) : null;
      if (!task || !plan) return sendJson(res, 404, { error: "Task not found in this workspace." });

      if (action === "complete") {
        if (task.status === "pending") return sendJson(res, 409, { error: "Approve the plan before completing a task." });
        task.status = "done";
        saveStore(store);
        return sendJson(res, 200, { task, message: "Completion recorded and verified in the local task store." });
      }

      if (task.status !== "done") return sendJson(res, 404, { error: "Completed task not found in this workspace." });
      task.status = "approved";
      saveStore(store);
      return sendJson(res, 200, { task, message: "Task returned to approved status." });
    }

    if (urlPath === "/api/history") {
      const store = loadStore();
      const user = getAuthUser(req, store);
      if (!user) return sendJson(res, 401, { error: "Please log in to access your roadmap history." });

      const parsedUrl = new URL(req.url || "/", `http://${HOST}:${PORT}`);
      const body = req.method === "POST" ? await readBody(req) : {};
      if (req.method === "DELETE" || (req.method === "POST" && body.action === "delete")) {
        const planId = String(parsedUrl.searchParams.get("planId") || body.planId || "").trim();
        const exists = store.plans.some((p) => p.id === planId && p.user_id === user.id);
        if (!exists) return sendJson(res, 404, { error: "That roadmap was not found in your history." });
        store.tasks = store.tasks.filter((t) => t.plan_id !== planId);
        store.plans = store.plans.filter((p) => p.id !== planId);
        saveStore(store);
        return sendJson(res, 200, { message: "Roadmap and its saved tasks deleted." });
      }

      if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed." });
      const userPlans = store.plans.filter((p) => p.user_id === user.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      const plans = userPlans.map((plan) => {
        const tasks = store.tasks.filter((t) => t.plan_id === plan.id);
        const total_tasks = tasks.length;
        const completed_tasks = tasks.filter((t) => t.status === "done").length;
        const approved_tasks = tasks.filter((t) => t.status === "approved").length;
        const pending_tasks = tasks.filter((t) => t.status === "pending").length;
        const completion_percent = total_tasks ? Math.round((completed_tasks / total_tasks) * 100) : 0;
        return {
          ...plan,
          total_tasks,
          completed_tasks,
          approved_tasks,
          pending_tasks,
          completion_percent,
          status: total_tasks > 0 && completed_tasks === total_tasks ? "completed" : "in_progress",
        };
      });
      return sendJson(res, 200, {
        plans,
        summary: {
          totalRoadmaps: plans.length,
          completedRoadmaps: plans.filter((p) => p.status === "completed").length,
          inProgressRoadmaps: plans.filter((p) => p.status !== "completed").length,
        },
      });
    }

    if (urlPath === "/api/mcp" && req.method === "POST") {
      const body = await readBody(req);
      const toolName = body?.params?.name;
      const args = body?.params?.arguments || {};
      const tasks = makeTasks(args.goal || "").map(([title, category, durationMinutes], idx) => ({
        day: idx + 1,
        title,
        category,
        durationMinutes,
        date: `DAY ${idx + 1}`,
      }));
      let resultObj = {};
      if (toolName === "generate_goal_roadmap") {
        resultObj = { goal: args.goal, tasks };
      } else if (toolName === "recommend_next_action") {
        const doneSet = new Set(args.completedDays || []);
        const nextAction = tasks.find((t) => !doneSet.has(t.day)) || null;
        resultObj = { nextAction, progressPercent: Math.round((doneSet.size / tasks.length) * 100) };
      } else if (toolName === "calculate_plan_progress") {
        const statuses = args.statuses || [];
        const done = statuses.filter((s) => s === "done").length;
        const total = statuses.length || 7;
        resultObj = { done, total, pending: total - done, completionPercent: Math.round((done / total) * 100) };
      }
      return sendJson(res, 200, {
        jsonrpc: "2.0",
        id: body?.id ?? 1,
        result: { content: [{ type: "text", text: JSON.stringify(resultObj) }] },
      });
    }

    const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
    const filePath = path.join(PUBLIC_DIR, rel);
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error("Local dev server error:", err);
    sendJson(res, 500, { error: "Internal server error." });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`LifePilot local dev server (no Postgres required) running at http://${HOST}:${PORT}`);
});
