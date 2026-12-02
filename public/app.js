(() => {
  const $ = (id) => document.getElementById(id);
  const form = $("goal-form");
  const goalInput = $("goal-input");
  const planBtn = $("plan-btn");

  let currentPlan = null;
  let currentTasks = [];
  let busy = false;
  let toastTimer = null;
  let currentUser = null;
  let sessionUser = null;
  let authMode = "login";
  let demoMode = false;
  let demoActive = false;
  let currentView = "overview";
  let taskFilter = "all";
  let agentRoadmap = null;
  let agentCompletedDays = [];
  let roadmapHistory = [];

  const RING_CIRCUMFERENCE = 113.1;

  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const dateFromISO = (value) => {
    const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };

  const formatDate = (date, options = { weekday: "short", month: "short", day: "numeric" }) =>
    new Intl.DateTimeFormat(undefined, options).format(date);

  const escapeHtml = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));

  const showToast = (message) => {
    const el = $("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
  };

  const formatHours = (minutes) => {
    const total = Number(minutes || 0);
    if (!total) return "0h planned";
    const h = Math.floor(total / 60);
    const m = total % 60;
    if (!h) return `${m}m planned`;
    return m ? `${h}h ${m}m planned` : `${h}h planned`;
  };

  const getGreetingPrefix = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "GOOD MORNING";
    if (hour < 17) return "GOOD AFTERNOON";
    return "GOOD EVENING";
  };

  const buildLocalDemoTasks = (goal) => {
    const g = String(goal || "").toLowerCase();
    let defs;
    if (g.includes("interview") || g.includes("software") || g.includes("sde") || g.includes("coding")) {
      defs = [
        ["Set your target role and map the interview format", "Strategy", 35],
        ["Review arrays, strings, and hash maps; solve 3 focused problems", "Core skills", 90],
        ["Practice binary search and two-pointer patterns; explain complexity aloud", "Core skills", 100],
        ["Revise OOP, collections, SQL, and one system-design foundation", "Fundamentals", 90],
        ["Complete a timed coding mock and write down every mistake", "Mock interview", 100],
        ["Practice behavioral stories using situation, action, and result", "Communication", 60],
        ["Run a final mock, review weak spots, and prepare questions for the interviewer", "Final review", 100],
      ];
    } else if (g.includes("hackathon") || g.includes("demo day") || g.includes("competition")) {
      defs = [
        ["Lock the problem statement, target user, and judging-track fit", "Strategy", 35],
        ["Build the single end-to-end workflow that proves the core idea", "Build", 100],
        ["Add input validation, useful empty states, and clear success/error feedback", "Reliability", 75],
        ["Test the main workflow from a fresh session and fix the top blockers", "QA", 90],
        ["Publish the source repository with a license and clear setup instructions", "Open source", 60],
        ["Record a concise demo showing the product working, not just slides", "Demo", 60],
        ["Verify every submission field, links, track eligibility, and final deadline", "Submission", 45],
      ];
    } else if (g.includes("exam") || g.includes("study") || g.includes("syllabus") || g.includes("semester")) {
      defs = [
        ["List the syllabus, exam format, and marks distribution", "Strategy", 35],
        ["Study the highest-weight topic using active recall", "Learning", 90],
        ["Solve practice questions without looking at the notes", "Practice", 90],
        ["Review mistakes and create a short weak-topic list", "Review", 40],
        ["Study the next high-priority topic and explain it aloud", "Learning", 90],
        ["Take a timed mini-mock and analyse the result", "Mock test", 90],
        ["Revise the weak areas and prepare an exam-day checklist", "Final review", 60],
      ];
    } else if (g.includes("project") || g.includes("website") || g.includes("app") || g.includes("launch") || g.includes("product")) {
      defs = [
        ["Define the target user, core problem, and one measurable success metric", "Product", 35],
        ["Build the primary user journey end to end", "Build", 100],
        ["Add validation, loading states, and clear error handling", "Reliability", 75],
        ["Test the journey on desktop and mobile; fix the highest-impact bugs", "QA", 75],
        ["Write a clear README with setup, features, limitations, and screenshots", "Documentation", 45],
        ["Deploy the project and test the public link in a fresh browser session", "Release", 60],
        ["Collect feedback and prioritise the next three improvements", "Iteration", 35],
      ];
    } else {
      defs = [
        ["Define what success looks like and list your constraints", "Strategy", 35],
        ["Break the goal into the three most important milestones", "Planning", 45],
        ["Complete the first focused work session", "Deep work", 60],
        ["Review progress and remove the biggest blocker", "Review", 30],
        ["Complete the next milestone and capture what you learned", "Execution", 60],
        ["Test your progress against the original goal", "Validation", 45],
        ["Review the outcome and create your next-step plan", "Reflection", 35],
      ];
    }
    return defs.map(([title, category, duration_minutes], idx) => ({
      id: `demo-task-${idx + 1}`,
      plan_id: "demo-plan-1",
      title,
      day_index: idx + 1,
      category,
      duration_minutes,
      status: "pending",
    }));
  };

  function renderWeekDates() {
    const grid = $("week-grid");
    if (!grid) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dates = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      return d;
    });

    grid.innerHTML = dates
      .map((d, i) => {
        const dayTask = currentTasks.find((t) => Number(t.day_index) === i + 1);
        let dotClass = i === 0 ? "filled" : "";
        if (dayTask) {
          dotClass = dayTask.status === "done" ? "filled" : "has-task";
        }
        return `<div class="week-day" title="${formatDate(d, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}"><span>${formatDate(d, { weekday: "short" }).slice(0, 1)}</span><strong>${d.getDate()}</strong><i class="day-dot ${dotClass}"></i></div>`;
      })
      .join("");

    const stamp = $("week-range");
    if (stamp) {
      stamp.textContent = `${formatDate(dates[0], { month: "short", day: "numeric" })} – ${formatDate(dates[6], { month: "short", day: "numeric" })}`;
    }
  }

  function formatTaskDate(task) {
    let start = dateFromISO(currentPlan?.start_date);
    if (!start && currentPlan?.created_at) {
      const created = new Date(currentPlan.created_at);
      if (!Number.isNaN(created.getTime())) {
        start = new Date(created.getFullYear(), created.getMonth(), created.getDate());
      }
    }
    if (!start) start = new Date();
    start.setDate(start.getDate() + Math.max(0, Number(task.day_index || 1) - 1));
    return formatDate(start);
  }

  const log = (title, detail, type = "normal", stamp = "JUST NOW") => {
    const list = $("activity-list");
    if (!list) return;
    const row = document.createElement("div");
    row.className = "activity-item";
    const marker = document.createElement("div");
    marker.className = "activity-marker " + (type === "success" ? "success" : type === "muted" ? "muted" : "");
    marker.textContent = type === "success" ? "✓" : type === "muted" ? "·" : "✦";
    const body = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = title;
    const p = document.createElement("p");
    p.textContent = detail;
    const small = document.createElement("small");
    small.textContent = stamp;
    body.append(strong, p, small);
    row.append(marker, body);
    list.prepend(row);
  };

  async function request(path, body) {
    const response = await fetch(path, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    return data;
  }

  function updateStatusPill() {
    const pill = $("workspace-status-pill");
    const text = $("workspace-status-text");
    if (!pill || !text) return;
    if (demoMode) {
      pill.classList.add("is-demo");
      text.textContent = "Demo preview (local)";
      return;
    }
    pill.classList.remove("is-demo");
    if (!currentPlan || !currentTasks.length) {
      text.textContent = "Ready when you are";
    } else if (currentTasks.every((t) => t.status === "done")) {
      text.textContent = "Mission complete";
    } else if (currentTasks.every((t) => t.status !== "pending")) {
      text.textContent = "Plan approved";
    } else {
      text.textContent = "Awaiting approval";
    }
  }

  function updateMetrics() {
    const done = currentTasks.filter((t) => t.status === "done").length;
    const totalMinutes = currentTasks.reduce((sum, t) => sum + Number(t.duration_minutes || 0), 0);

    $("metric-mission").textContent = currentPlan
      ? currentPlan.goal.length > 26
        ? currentPlan.goal.slice(0, 26) + "…"
        : currentPlan.goal
      : "—";
    $("metric-mission").title = currentPlan?.goal || "";
    $("metric-mission-note").textContent = currentPlan
      ? `${currentTasks.filter((t) => t.status !== "done").length} remaining steps`
      : "The goal you’re moving toward";

    $("metric-actions").textContent = currentTasks.length;
    $("metric-hours").textContent = formatHours(totalMinutes);
    $("metric-done").textContent = done;

    const pct = currentTasks.length ? Math.round((done / currentTasks.length) * 100) : 0;
    $("metric-percent").textContent = pct + "% complete";
    $("progress-fill").style.width = pct + "%";

    const ring = $("progress-ring-circle");
    if (ring) {
      ring.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - pct / 100));
    }

    $("nav-count").textContent = currentTasks.length;
    updateStatusPill();
    renderWeekDates();
  }

  function setActiveView(view, push = true) {
    currentView = view;
    document.body.classList.remove("view-overview", "view-roadmap", "view-activity", "view-history");
    document.body.classList.add(`view-${view}`);

    const historyPanel = $("history-panel");
    if (historyPanel) historyPanel.hidden = view !== "history";

    document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
      const active = btn.dataset.view === view;
      btn.classList.toggle("active", active);
      if (active) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });

    document.querySelectorAll(".mobile-tab[data-view]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === view);
    });

    const labels = {
      overview: "Overview",
      roadmap: "My roadmap",
      activity: "Activity",
      history: "Roadmap history",
    };
    const crumb = $("breadcrumb-current");
    if (crumb) crumb.textContent = labels[view] || "Overview";
    if (push && currentUser) pushRoute("#" + view);
    if (view === "history") refreshRoadmapHistory();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderRoadmapHistory(data) {
    roadmapHistory = data.plans || [];
    const summary = data.summary || {};
    if ($("history-total")) $("history-total").textContent = summary.totalRoadmaps || 0;
    if ($("history-completed")) $("history-completed").textContent = summary.completedRoadmaps || 0;
    if ($("history-active")) $("history-active").textContent = summary.inProgressRoadmaps || 0;
    if ($("history-count")) $("history-count").textContent = summary.totalRoadmaps || 0;
    if ($("history-count-top")) $("history-count-top").textContent = summary.totalRoadmaps || 0;

    const list = $("history-list");
    if (!list) return;
    if (!roadmapHistory.length) {
      list.innerHTML = '<div class="history-empty">Your saved roadmaps will appear here as you create goals. Start with a goal above, and your journey will be recorded automatically.</div>';
      return;
    }

    list.innerHTML = roadmapHistory
      .map((plan) => {
        const completed = plan.status === "completed";
        const pct = Number(plan.completion_percent || 0);
        const date = plan.created_at
          ? formatDate(new Date(plan.created_at), { year: "numeric", month: "short", day: "numeric" })
          : "Date unavailable";
        return `<article class="history-item">
          <div>
            <h3>${escapeHtml(plan.goal)}</h3>
            <p>Created ${escapeHtml(date)} · ${Number(plan.completed_tasks)}/${Number(plan.total_tasks)} tasks complete · ${pct}%</p>
            <div class="history-progress" aria-label="${pct} percent complete"><span style="width:${pct}%"></span></div>
          </div>
          <div class="history-item-actions">
            <span class="history-status ${completed ? "" : "active"}">${completed ? "Completed" : "In progress"}</span>
            <button type="button" class="history-open" data-history-plan="${escapeHtml(plan.id)}">Open roadmap ↗</button>
            <button type="button" class="history-delete" data-delete-plan="${escapeHtml(plan.id)}" aria-label="Delete roadmap: ${escapeHtml(plan.goal)}">Delete</button>
          </div>
        </article>`;
      })
      .join("");

    list.querySelectorAll("[data-history-plan]").forEach((button) =>
      button.addEventListener("click", () => openHistoricalPlan(button.dataset.historyPlan))
    );
    list.querySelectorAll("[data-delete-plan]").forEach((button) =>
      button.addEventListener("click", () => deleteHistoricalPlan(button.dataset.deletePlan, button))
    );
  }

  async function refreshRoadmapHistory() {
    if (demoMode) {
      const doneCount = currentTasks.filter((t) => t.status === "done").length;
      const total = currentTasks.length;
      const plans = currentPlan
        ? [
            {
              id: currentPlan.id,
              goal: currentPlan.goal,
              created_at: new Date().toISOString(),
              total_tasks: total,
              completed_tasks: doneCount,
              completion_percent: total ? Math.round((doneCount / total) * 100) : 0,
              status: total > 0 && doneCount === total ? "completed" : "in_progress",
            },
          ]
        : [];
      renderRoadmapHistory({
        plans,
        summary: {
          totalRoadmaps: plans.length,
          completedRoadmaps: plans.filter((p) => p.status === "completed").length,
          inProgressRoadmaps: plans.filter((p) => p.status !== "completed").length,
        },
      });
      return;
    }
    try {
      const data = await request("/api/history");
      renderRoadmapHistory(data);
    } catch (error) {
      if ($("history-list")) {
        $("history-list").innerHTML = `<div class="history-empty">${escapeHtml(error.message || "Could not load roadmap history.")}</div>`;
      }
    }
  }

  async function openHistoricalPlan(planId) {
    if (demoMode) {
      setActiveView("roadmap");
      return;
    }
    try {
      const data = await request("/api/plan?planId=" + encodeURIComponent(planId));
      currentPlan = data.plan;
      currentTasks = data.tasks || [];
      goalInput.value = currentPlan?.goal || "";
      taskFilter = "all";
      updateFilterPills();
      renderTasks();
      log("Previous roadmap opened", currentPlan?.goal || "", "success", "HISTORY RESTORED");
      setActiveView("roadmap");
      showToast("Previous roadmap loaded. You can continue tracking its tasks.");
    } catch (error) {
      showToast(error.message || "Could not open that roadmap.");
    }
  }

  async function deleteHistoricalPlan(planId, button) {
    const plan = roadmapHistory.find((item) => String(item.id) === String(planId));
    if (!plan) return;
    if (!window.confirm("Delete this roadmap and all its saved tasks? This cannot be undone.")) return;
    button.disabled = true;

    if (demoMode) {
      currentPlan = null;
      currentTasks = [];
      renderTasks();
      await refreshRoadmapHistory();
      showToast("Demo roadmap cleared.");
      return;
    }

    try {
      const response = await fetch("/api/history", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ action: "delete", planId }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Could not delete this roadmap.");
      if (String(currentPlan?.id) === String(planId)) {
        currentPlan = null;
        currentTasks = [];
        renderTasks();
      }
      await refreshRoadmapHistory();
      showToast("Roadmap deleted from your history.");
    } catch (error) {
      showToast(error.message || "Could not delete this roadmap.");
      button.disabled = false;
    }
  }

  function renderTasks() {
    const list = $("task-list");
    const empty = $("empty-plan");
    const footer = $("plan-footer");
    const toolbar = $("task-toolbar");
    const planStatus = $("plan-status");

    if (!currentPlan || !currentTasks.length) {
      empty.hidden = false;
      list.hidden = true;
      footer.hidden = true;
      if (toolbar) toolbar.hidden = true;
      planStatus.textContent = "WAITING FOR A GOAL";
      planStatus.className = "muted-label";
      updateMetrics();
      return;
    }

    empty.hidden = true;
    list.hidden = false;
    footer.hidden = false;
    if (toolbar) toolbar.hidden = false;

    const allApproved = currentTasks.every((t) => t.status !== "pending");
    const allDone = currentTasks.every((t) => t.status === "done");

    planStatus.textContent = allDone ? "MISSION COMPLETE" : allApproved ? "PLAN APPROVED" : "REVIEW REQUIRED";
    planStatus.className = "muted-label " + (allApproved ? "status-approved" : "status-review");

    $("approval-copy").textContent = allApproved
      ? allDone
        ? "All actions marked complete."
        : "Plan approved · click any checkbox to mark an action done."
      : "Inspect your seven-day actions before approving.";

    $("approve-btn").disabled = allApproved;
    $("approve-btn").classList.toggle("approved", allApproved);
    $("approve-btn").innerHTML = allApproved
      ? allDone
        ? "Mission complete ✓"
        : "Plan approved ✓"
      : "Approve plan <span>✓</span>";

    const filteredTasks = currentTasks.filter((t) => (taskFilter === "all" ? true : t.status === taskFilter));
    const summaryEl = $("toolbar-summary");
    if (summaryEl) {
      summaryEl.textContent = `${filteredTasks.length} of ${currentTasks.length} actions`;
    }

    if (!filteredTasks.length) {
      list.innerHTML = `<div class="empty-state" style="padding:28px 16px"><p style="margin:0">No actions match the <strong>${escapeHtml(taskFilter)}</strong> filter yet.</p></div>`;
    } else {
      list.innerHTML = filteredTasks
        .map((t) => {
          const done = t.status === "done";
          const approved = t.status === "approved";
          const stateClass = done ? "done" : approved ? "approved" : "";
          const icon = done ? "✓" : approved ? "○" : "·";
          const buttonLabel = done ? "Reopen task" : approved ? "Mark done" : "Pending approval";
          return `<div class="task-row ${done ? "is-done" : ""}">
            <button class="task-check ${stateClass}" data-task="${escapeHtml(t.id)}" data-status="${escapeHtml(t.status)}" aria-label="${buttonLabel}" title="${buttonLabel}">${icon}</button>
            <div>
              <div class="task-title">${escapeHtml(t.title)}</div>
              <div class="task-meta">
                <span class="cat-badge">${escapeHtml(t.category)}</span>
                <span>${Number(t.duration_minutes)} min</span>
                <span>·</span>
                <span>${escapeHtml(formatTaskDate(t))}</span>
              </div>
            </div>
            <span class="day-chip">DAY ${Number(t.day_index)}</span>
          </div>`;
        })
        .join("");

      list.querySelectorAll(".task-check").forEach((btn) =>
        btn.addEventListener("click", async () => {
          const status = btn.dataset.status;
          if (status === "pending") {
            showToast("Approve the plan before marking actions complete.");
            return;
          }
          btn.disabled = true;
          const action = status === "done" ? "reopen" : "complete";
          if (demoMode) {
            const nextStatus = action === "reopen" ? "approved" : "done";
            let updatedTask = null;
            currentTasks = currentTasks.map((t) => {
              if (t.id === btn.dataset.task) {
                updatedTask = { ...t, status: nextStatus };
                return updatedTask;
              }
              return t;
            });
            renderTasks();
            if (updatedTask) {
              log(
                action === "reopen" ? "Action reopened" : "Action completed",
                updatedTask.title,
                action === "reopen" ? "normal" : "success",
                "DEMO SESSION"
              );
            }
            showToast(action === "reopen" ? "Task returned to approved status." : "Completion recorded in demo session.");
            return;
          }

          try {
            const result = await request("/api/task", { taskId: btn.dataset.task, action });
            currentTasks = currentTasks.map((t) => (t.id === result.task.id ? result.task : t));
            renderTasks();
            refreshRoadmapHistory();
            log(
              action === "reopen" ? "Action reopened" : "Action completed",
              result.task.title,
              action === "reopen" ? "normal" : "success",
              "PERSISTED TO TASK STORE"
            );
            showToast(result.message);
          } catch (e) {
            showToast(e.message);
            btn.disabled = false;
          }
        })
      );
    }

    updateMetrics();
  }

  async function loadLatest() {
    if (demoMode) {
      renderTasks();
      return;
    }
    try {
      const data = await request("/api/plan");
      currentPlan = data.plan;
      currentTasks = data.tasks || [];
      if (currentPlan) {
        log(
          "Restored your latest mission",
          "Loaded the saved plan and task statuses from the backend.",
          "success",
          "SESSION RESTORED"
        );
      }
      renderTasks();
    } catch (e) {
      showToast("Backend not ready yet: " + e.message);
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (busy) return;
    const goal = goalInput.value.trim();
    if (goal.length < 8) {
      showToast("Add a little more detail to your goal.");
      return;
    }

    busy = true;
    planBtn.disabled = true;
    planBtn.innerHTML = '<span>Building your roadmap…</span><span class="button-arrow">◌</span>';
    $("activity-list").innerHTML = "";
    log("Understanding your goal", "Reading your objective and timeline.", "normal", "STEP 1 OF 3");

    if (demoMode) {
      currentPlan = { id: "demo-plan-1", goal, start_date: todayISO() };
      currentTasks = buildLocalDemoTasks(goal);
      taskFilter = "all";
      updateFilterPills();
      log("Plan created", `Generated ${currentTasks.length} daily actions with categories and time estimates.`, "success", "STEP 2 OF 3");
      log("Waiting for your approval", "No task was marked approved or completed. You stay in control.", "normal", "STEP 3 OF 3");
      renderTasks();
      refreshRoadmapHistory();
      showToast("Your demo roadmap is ready for review.");
      $("plan-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
      busy = false;
      planBtn.disabled = false;
      planBtn.innerHTML = '<span>Build my roadmap</span><span class="button-arrow">↗</span>';
      return;
    }

    try {
      const data = await request("/api/plan", { goal, startDate: todayISO() });
      currentPlan = data.plan;
      currentTasks = data.tasks || [];
      taskFilter = "all";
      updateFilterPills();
      log(
        "Plan created",
        `Generated ${currentTasks.length} daily actions with categories and time estimates.`,
        "success",
        "STEP 2 OF 3"
      );
      log(
        "Waiting for your approval",
        "No task was marked approved or completed. You stay in control.",
        "normal",
        "STEP 3 OF 3"
      );
      renderTasks();
      refreshRoadmapHistory();
      showToast("Your action plan is ready for review.");
      speak("Your seven day action plan is ready. Please review it and approve before marking any action complete.");
      $("plan-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (err) {
      log("Could not create the plan", err.message, "normal", "ACTION NEEDED");
      showToast(err.message);
    } finally {
      busy = false;
      planBtn.disabled = false;
      planBtn.innerHTML = '<span>Build my roadmap</span><span class="button-arrow">↗</span>';
    }
  });

  $("approve-btn").addEventListener("click", async () => {
    const btn = $("approve-btn");
    btn.disabled = true;

    if (demoMode) {
      if (!currentPlan || !currentTasks.length || !currentTasks.some((t) => t.status === "pending")) {
        btn.disabled = false;
        return;
      }
      currentTasks = currentTasks.map((t) => (t.status === "pending" ? { ...t, status: "approved" } : t));
      renderTasks();
      refreshRoadmapHistory();
      log("Plan approved by you", "All 7 tasks approved in your demo session.", "success", "APPROVAL RECORDED");
      showToast("Plan approved. You can now mark actions complete.");
      return;
    }

    try {
      if (currentPlan?.id) {
        const selected = await request("/api/plan?planId=" + encodeURIComponent(currentPlan.id));
        if (selected.plan?.id && (selected.tasks || []).length) {
          currentPlan = selected.plan;
          currentTasks = selected.tasks;
        } else {
          currentPlan = null;
          currentTasks = [];
        }
      }
      if (!currentPlan?.id || !currentTasks.length) {
        const latest = await request("/api/plan");
        if (latest.plan?.id && (latest.tasks || []).length) {
          currentPlan = latest.plan;
          currentTasks = latest.tasks;
        }
      }
      if ((!currentPlan?.id || !currentTasks.length) && goalInput.value.trim().length >= 8) {
        const saved = await request("/api/plan", { goal: goalInput.value.trim(), startDate: todayISO() });
        currentPlan = saved.plan;
        currentTasks = saved.tasks || [];
        refreshRoadmapHistory();
        log("Plan saved for approval", "Saved the current goal before applying your approval.", "success", "ROADMAP SAVED");
      }
      if (!currentPlan?.id || !currentTasks.length) {
        showToast("Create a roadmap first, then approve its saved actions.");
        setActiveView("roadmap");
        return;
      }
      renderTasks();
      if (!currentTasks.some((t) => t.status === "pending")) {
        showToast("This roadmap has no pending tasks to approve.");
        return;
      }
      const data = await request("/api/task", { taskId: "all", planId: currentPlan.id, action: "approve_all" });
      currentTasks = data.tasks || [];
      renderTasks();
      refreshRoadmapHistory();
      log("Plan approved by you", data.message, "success", "APPROVAL RECORDED");
      showToast(data.message);
      speak("Plan approved. You can now mark actions complete as you do them.");
    } catch (e) {
      showToast(e.message);
    } finally {
      btn.disabled = false;
    }
  });

  function updateFilterPills() {
    document.querySelectorAll(".filter-pill[data-filter]").forEach((pill) => {
      pill.classList.toggle("active", pill.dataset.filter === taskFilter);
    });
  }

  document.querySelectorAll(".filter-pill[data-filter]").forEach((pill) => {
    pill.addEventListener("click", () => {
      taskFilter = pill.dataset.filter || "all";
      updateFilterPills();
      renderTasks();
    });
  });

  document.querySelectorAll("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => setActiveView(btn.dataset.view || "overview"));
  });

  $("nav-history-top")?.addEventListener("click", () => setActiveView("history"));
  $("refresh-history")?.addEventListener("click", refreshRoadmapHistory);

  // Conversational Voice Agent powered by /api/mcp (with local demo fallback)
  const agentForm = $("voice-agent-form");
  const agentInput = $("voice-agent-input");
  const agentSend = $("voice-agent-send");
  const agentConversation = $("voice-conversation");

  function addAgentMessage(role, message, stamp) {
    if (!agentConversation) return null;
    const item = document.createElement("div");
    item.className = "voice-message " + (role === "user" ? "user-message" : "assistant-message");
    const avatar = document.createElement("span");
    avatar.className = "message-avatar";
    avatar.textContent = role === "user" ? (currentUser?.display_name || "Y").trim().charAt(0).toUpperCase() : "L";
    const body = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = role === "user" ? "You" : "LifePilot";
    const paragraph = document.createElement("p");
    paragraph.textContent = message;
    body.append(name, paragraph);
    if (stamp) {
      const small = document.createElement("small");
      small.textContent = stamp;
      body.append(small);
    }
    item.append(avatar, body);
    agentConversation.append(item);
    agentConversation.scrollTop = agentConversation.scrollHeight;
    return body;
  }

  async function callMcpTool(name, args) {
    if (demoMode) {
      const tasks = buildLocalDemoTasks(args.goal || "").map((t) => ({
        day: t.day_index,
        title: t.title,
        category: t.category,
        durationMinutes: t.duration_minutes,
        date: `DAY ${t.day_index}`,
      }));
      if (name === "generate_goal_roadmap") {
        return { goal: args.goal, tasks };
      }
      const completed = new Set(args.completedDays || []);
      if (name === "recommend_next_action") {
        const nextAction = tasks.find((t) => !completed.has(t.day)) || null;
        return { nextAction, progressPercent: Math.round((completed.size / tasks.length) * 100) };
      }
      if (name === "calculate_plan_progress") {
        const statuses = args.statuses || [];
        const done = statuses.filter((s) => s === "done").length;
        const total = statuses.length || 7;
        return { done, total, pending: total - done, completionPercent: Math.round((done / total) * 100) };
      }
    }
    const response = await fetch("/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method: "tools/call", params: { name, arguments: args } }),
    });
    const raw = await response.text();
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch (_) {
      const line = raw.split("\n").find((part) => part.startsWith("data:"));
      if (line) {
        try {
          payload = JSON.parse(line.slice(5).trim());
        } catch (_) {}
      }
    }
    if (!response.ok) throw new Error(payload?.error?.message || "LifePilot could not reach its planning tools. Please try again.");
    if (!payload) throw new Error("The planning service returned an unreadable response.");
    if (payload.error) throw new Error(payload.error.message || "The planning tool returned an error.");
    if (payload.result?.isError) {
      const text = payload.result.content?.find((part) => part.type === "text")?.text;
      throw new Error(text || "The planning tool could not complete that request.");
    }
    const text = payload.result?.content?.find((part) => part.type === "text")?.text;
    if (!text) throw new Error("The planning tool returned no result.");
    try {
      return JSON.parse(text);
    } catch (_) {
      return { message: text };
    }
  }

  function addRoadmapCard(body, roadmap, savedPlanId) {
    if (!body) return;
    const card = document.createElement("div");
    card.className = "voice-result-card";
    const head = document.createElement("div");
    head.className = "voice-result-head";
    const title = document.createElement("span");
    title.textContent = "YOUR 7-DAY ROADMAP";
    const count = document.createElement("span");
    count.textContent = (roadmap.tasks || []).length + " ACTIONS";
    head.append(title, count);
    card.append(head);
    (roadmap.tasks || []).forEach((task) => {
      const row = document.createElement("div");
      row.className = "voice-result-task";
      const day = document.createElement("span");
      day.textContent = "D" + task.day;
      const details = document.createElement("div");
      const taskTitle = document.createElement("strong");
      taskTitle.textContent = task.title;
      const category = document.createElement("p");
      category.textContent = task.category + " · " + task.durationMinutes + " min";
      details.append(taskTitle, category);
      const date = document.createElement("small");
      date.textContent = task.date || "DAY " + task.day;
      row.append(day, details, date);
      card.append(row);
    });
    const actions = document.createElement("div");
    actions.className = "voice-result-actions";
    const review = document.createElement("button");
    review.type = "button";
    review.textContent = "Open in My Roadmap ↗";
    review.addEventListener("click", () => openHistoricalPlan(savedPlanId));
    const next = document.createElement("button");
    next.type = "button";
    next.className = "secondary";
    next.textContent = "Recommend next step";
    next.addEventListener("click", () => runAgentAction("next"));
    actions.append(review, next);
    card.append(actions);
    body.append(card);
  }

  async function runAgentAction(action, goalOverride) {
    if (!agentSend || agentSend.disabled) return;
    const goal = (goalOverride || agentRoadmap?.goal || goalInput.value || "").trim();
    if (action !== "roadmap" && action !== "history" && !agentRoadmap) {
      addAgentMessage("assistant", "Start by telling me your goal. I will create a roadmap first, then recommend a next step or calculate progress.");
      return;
    }
    if (action === "roadmap" && goal.length < 8) {
      addAgentMessage("assistant", "Tell me a little more about what you want to achieve so I can prepare a useful roadmap.");
      return;
    }
    agentSend.disabled = true;
    const previousLabel = agentSend.innerHTML;
    agentSend.innerHTML = "Working… <span>◌</span>";
    try {
      if (action === "history") {
        await refreshRoadmapHistory();
        const total = roadmapHistory.length;
        const completed = roadmapHistory.filter((p) => p.status === "completed").length;
        addAgentMessage(
          "assistant",
          `You have created ${total} roadmaps so far. ${completed} are completed and ${total - completed} are still in progress.`,
          "SAVED ROADMAP HISTORY"
        );
        setActiveView("history");
      } else if (action === "roadmap") {
        addAgentMessage("assistant", "I am mapping your goal into seven focused steps and saving it as a draft in your workspace.", "MCP · GENERATE GOAL ROADMAP");
        const result = await callMcpTool("generate_goal_roadmap", { goal, startDate: todayISO() });
        agentRoadmap = result;
        agentCompletedDays = [];
        let savedPlanId = "demo-plan-1";
        if (demoMode) {
          currentPlan = { id: "demo-plan-1", goal, start_date: todayISO() };
          currentTasks = buildLocalDemoTasks(goal);
        } else {
          const saved = await request("/api/plan", { goal, startDate: todayISO() });
          currentPlan = saved.plan;
          currentTasks = saved.tasks || [];
          savedPlanId = saved.plan.id;
        }
        renderTasks();
        refreshRoadmapHistory();
        const body = addAgentMessage(
          "assistant",
          `Your roadmap is ready and saved: ${(result.tasks?.length || 7)} focused actions for “${result.goal || goal}”. Open My Roadmap to review and approve.`,
          "ROADMAP SAVED · AWAITING REVIEW"
        );
        addRoadmapCard(body, result, savedPlanId);
        speak("Your seven day roadmap is saved and ready for review.");
      } else if (action === "next") {
        const result = await callMcpTool("recommend_next_action", { goal, completedDays: agentCompletedDays });
        const next = result.nextAction;
        if (!next) {
          addAgentMessage("assistant", "You have marked every day complete in this conversation. Choose your next goal when ready.", "MCP · NEXT ACTION");
        } else {
          const body = addAgentMessage(
            "assistant",
            `I suggest starting with Day ${next.day}: ${next.title}. Estimated at ${next.durationMinutes} minutes (${result.progressPercent}% complete).`,
            "MCP · NEXT ACTION RECOMMENDATION"
          );
          const actions = document.createElement("div");
          actions.className = "voice-result-actions";
          const done = document.createElement("button");
          done.type = "button";
          done.textContent = `Count Day ${next.day} complete in check`;
          done.addEventListener("click", async () => {
            if (!agentCompletedDays.includes(next.day)) agentCompletedDays.push(next.day);
            const statuses = Array.from({ length: 7 }, (_, i) => (agentCompletedDays.includes(i + 1) ? "done" : "pending"));
            const progress = await callMcpTool("calculate_plan_progress", { statuses });
            addAgentMessage("assistant", `Progress check: ${progress.done} of ${progress.total} days complete (${progress.completionPercent}%).`, "LOCAL CONVERSATION STATE");
          });
          const progressBtn = document.createElement("button");
          progressBtn.type = "button";
          progressBtn.className = "secondary";
          progressBtn.textContent = "Calculate progress";
          progressBtn.addEventListener("click", () => runAgentAction("progress"));
          actions.append(done, progressBtn);
          body?.append(actions);
          speak(`Your next step is ${next.title}.`);
        }
      } else if (action === "progress") {
        const statuses = Array.from({ length: 7 }, (_, i) => (agentCompletedDays.includes(i + 1) ? "done" : "pending"));
        const result = await callMcpTool("calculate_plan_progress", { statuses });
        addAgentMessage(
          "assistant",
          `Your conversational progress check is ${result.done} of ${result.total} days complete (${result.completionPercent}%). ${result.pending} days remain pending.`,
          "MCP · PLAN PROGRESS"
        );
      }
    } catch (error) {
      addAgentMessage("assistant", error.message || "I could not complete that request. Please try again.", "PLEASE TRY AGAIN");
    } finally {
      agentSend.disabled = false;
      agentSend.innerHTML = previousLabel;
    }
  }

  function classifyAgentIntent(message) {
    const text = message.toLowerCase();
    if (/\b(history|previous roadmaps?|past goals?|all my goals|how many goals|roadmaps? (have i|did i) (complete|finish|create)|completed roadmaps?)\b/.test(text)) return "history";
    if (/\b(progress|percentage|percent|how much.*done|how many.*complete|status)\b/.test(text)) return "progress";
    if (/\b(next|what should i do|recommend|suggest|first step|up next)\b/.test(text)) return "next";
    return "roadmap";
  }

  agentForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = agentInput.value.trim();
    if (!message) return;
    addAgentMessage("user", message, "YOUR REQUEST");
    agentInput.value = "";
    const intent = classifyAgentIntent(message);
    runAgentAction(intent, intent === "roadmap" ? message : undefined);
  });

  document.querySelectorAll("[data-voice-prompt]").forEach((button) =>
    button.addEventListener("click", () => {
      const prompt = button.dataset.voicePrompt || "";
      if (agentInput) agentInput.value = prompt;
      addAgentMessage("user", prompt, "QUICK PROMPT");
      runAgentAction("roadmap", prompt);
    })
  );

  document.querySelectorAll("[data-voice-action]").forEach((button) =>
    button.addEventListener("click", () => {
      const action = button.dataset.voiceAction;
      addAgentMessage("user", action === "next" ? "What should I do next?" : "Show my plan progress.", "QUICK ACTION");
      runAgentAction(action);
    })
  );

  const agentMic = $("voice-agent-mic");
  if (agentMic) {
    agentMic.addEventListener("click", () => {
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Recognition) {
        showToast("Voice input is not supported here. Type your request or try a supported browser.");
        return;
      }
      const recognition = new Recognition();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      agentMic.disabled = true;
      agentMic.textContent = "…";
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript && agentInput) {
          agentInput.value = transcript;
          agentInput.focus();
          showToast("Voice captured. Send your request when ready.");
        }
      };
      recognition.onerror = (event) =>
        showToast(event.error === "not-allowed" ? "Allow microphone access to use voice input." : "I could not capture that. Please try again or type your request.");
      recognition.onend = () => {
        agentMic.disabled = false;
        agentMic.textContent = "◖";
      };
      try {
        recognition.start();
      } catch (_) {
        agentMic.disabled = false;
        agentMic.textContent = "◖";
        showToast("Voice input could not start. Please try again.");
      }
    });
  }

  const quickGoalBtn = $("quick-goal-btn");
  if (quickGoalBtn) {
    quickGoalBtn.addEventListener("click", () => {
      setActiveView("overview");
      $("composer-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => goalInput?.focus(), 250);
    });
  }

  $("help-btn").addEventListener("click", () => $("help-dialog").showModal());
  $("close-help").addEventListener("click", () => $("help-dialog").close());
  $("help-dialog").addEventListener("click", (e) => {
    if (e.target === $("help-dialog")) $("help-dialog").close();
  });

  const forgotBtn = $("forgot-btn");
  const forgotDialog = $("forgot-dialog");
  if (forgotBtn && forgotDialog) {
    forgotBtn.addEventListener("click", () => forgotDialog.showModal());
    $("close-forgot")?.addEventListener("click", () => forgotDialog.close());
    forgotDialog.addEventListener("click", (e) => {
      if (e.target === forgotDialog) forgotDialog.close();
    });
    $("forgot-create-btn")?.addEventListener("click", () => {
      forgotDialog.close();
      setAuthMode("signup");
      $("auth-name")?.focus();
    });
  }

  const speak = (message) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.rate = 1;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  };

  const voiceBtn = $("voice-btn");
  if (voiceBtn) {
    voiceBtn.addEventListener("click", () => {
      const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!Recognition) {
        showToast("Voice input is not supported in this browser. Try the latest Chrome, or type your goal.");
        return;
      }
      const recognition = new Recognition();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      voiceBtn.disabled = true;
      voiceBtn.classList.add("is-listening");
      voiceBtn.textContent = "Listening…";
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          goalInput.value = transcript;
          showToast("Voice captured. Review the text, then build your plan.");
          speak("I heard your goal. Please review it, then choose build my roadmap.");
        }
      };
      recognition.onerror = (event) =>
        showToast(
          event.error === "not-allowed"
            ? "Microphone permission was blocked. Allow microphone access and try again."
            : "I couldn't capture that. Please try again or type your goal."
        );
      recognition.onend = () => {
        voiceBtn.disabled = false;
        voiceBtn.classList.remove("is-listening");
        voiceBtn.innerHTML = '<span class="mic-symbol">◖</span> Use voice';
      };
      try {
        recognition.start();
      } catch (_) {
        voiceBtn.disabled = false;
        voiceBtn.classList.remove("is-listening");
        voiceBtn.innerHTML = '<span class="mic-symbol">◖</span> Use voice';
        showToast("Voice input couldn't start. Please try again.");
      }
    });
  }

  document.querySelectorAll(".starter-chip[data-goal]").forEach((chip) => {
    chip.addEventListener("click", () => {
      goalInput.value = chip.dataset.goal || "";
      goalInput.focus();
      showToast("Starter goal added. Make it yours, then build your roadmap.");
    });
  });

  // Password visibility toggle
  const pwInput = $("auth-password");
  const pwToggle = $("pw-toggle");
  if (pwToggle && pwInput) {
    pwToggle.addEventListener("click", () => {
      const showing = pwInput.type === "text";
      pwInput.type = showing ? "password" : "text";
      pwToggle.setAttribute("aria-pressed", String(!showing));
      pwToggle.setAttribute("aria-label", showing ? "Show password" : "Hide password");
      const openIcon = pwToggle.querySelector(".eye-open");
      const closedIcon = pwToggle.querySelector(".eye-closed");
      if (openIcon && closedIcon) {
        openIcon.hidden = !showing;
        closedIcon.hidden = showing;
      }
    });
  }

  // Password strength meter
  function updatePasswordStrength() {
    const wrap = $("pw-strength");
    const bars = $("pw-bars");
    const hint = $("pw-hint");
    if (!wrap || !bars || !hint) return;
    if (authMode !== "signup") {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    const val = pwInput.value || "";
    let score = 0;
    if (val.length >= 10) score += 1;
    if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score += 1;
    if (/\d/.test(val)) score += 1;
    if (/[^A-Za-z0-9]/.test(val) || val.length >= 14) score += 1;
    if (!val.length) score = 0;
    bars.dataset.score = String(score);
    const labels = ["Use at least 10 characters", "Weak · add more length", "Fair · mix letters & numbers", "Good password", "Strong password"];
    hint.textContent = labels[score] || labels[0];
  }
  pwInput?.addEventListener("input", updatePasswordStrength);

  function pushRoute(hash, replace = false) {
    const base = window.location.pathname + window.location.search;
    const target = hash ? (hash.startsWith("#") ? hash : "#" + hash) : base;
    const current = window.location.hash || base;
    if (current === target) return;
    if (replace) history.replaceState(null, "", target);
    else history.pushState(null, "", target);
  }

  function setAuthMode(mode, push = false) {
    authMode = mode;
    const signup = mode === "signup";
    $("auth-title").textContent = signup ? "Create your workspace." : "Welcome back.";
    $("auth-subtitle").textContent = signup
      ? "Create an account to keep your plans private and synced."
      : "Sign in to continue working toward your goals.";
    $("auth-name-wrap").hidden = !signup;
    $("auth-name").required = signup;
    $("auth-submit").innerHTML = signup
      ? '<span>Create workspace</span><span class="button-arrow">↗</span>'
      : '<span>Log in to workspace</span><span class="button-arrow">↗</span>';
    $("auth-toggle-copy").textContent = signup ? "Already have an account?" : "New to LifePilot?";
    $("auth-toggle").textContent = signup ? "Log in" : "Create an account";
    $("auth-password").autocomplete = signup ? "new-password" : "current-password";
    $("auth-error").textContent = "";

    const forgot = $("forgot-btn");
    if (forgot) forgot.hidden = signup;
    const metaRow = $("auth-meta-row");
    if (metaRow) metaRow.hidden = signup;

    $("tab-login")?.classList.toggle("active", !signup);
    $("tab-login")?.setAttribute("aria-selected", String(!signup));
    $("tab-signup")?.classList.toggle("active", signup);
    $("tab-signup")?.setAttribute("aria-selected", String(signup));

    if (push && !$("auth-screen").hidden) {
      pushRoute(signup ? "#signup" : "#login");
    }

    updatePasswordStrength();
  }

  function showLandingPage(push = true, scrollTop = true) {
    $("landing-screen").hidden = false;
    $("auth-screen").hidden = true;
    $("app-shell").hidden = true;
    if (push) pushRoute("");
    if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openAuthScreen(mode = "login", push = true) {
    setAuthMode(mode, false);
    $("landing-screen").hidden = true;
    $("auth-screen").hidden = false;
    $("app-shell").hidden = true;
    if (push) pushRoute(mode === "signup" ? "#signup" : "#login");
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(() => {
      if (mode === "signup") $("auth-name")?.focus();
      else $("auth-email")?.focus();
    }, 150);
  }

  function launchDemoWorkspace(view = "overview", push = true) {
    demoMode = true;
    demoActive = true;
    if (!currentPlan || !currentTasks.length) {
      const goal = "Prepare for a software engineering interview in 7 days. I have 2 hours each evening.";
      currentPlan = { id: "demo-plan-1", goal, start_date: todayISO() };
      currentTasks = buildLocalDemoTasks(goal).map((t, i) => ({
        ...t,
        status: i < 2 ? "done" : "approved",
      }));
      $("activity-list").innerHTML = "";
      log("Demo workspace loaded", "Explore the layout, approve plans, and check off actions locally.", "muted", "DEMO PREVIEW");
      log("Plan approved by you", "Approved 7 actions for your interview prep roadmap.", "success", "SAMPLE STATE");
      log("Action completed", currentTasks[1].title, "success", "SAMPLE STATE");
    }
    enterWorkspace({ display_name: "Alex Rivera", email: "demo@lifepilot.app" }, view, push);
    if (push) showToast("Signed in to interactive demo workspace.");
  }

  function enterWorkspace(user, initialView = "overview", push = true) {
    if (!user) return;
    const wasSameUser = currentUser && currentUser.email === user.email;
    currentUser = user;
    if (!demoMode) sessionUser = user;
    $("landing-screen").hidden = true;
    $("auth-screen").hidden = true;
    $("app-shell").hidden = false;

    const displayName = user.display_name || "My workspace";
    const firstName = displayName.split(/\s+/)[0];
    $("profile-name").textContent = displayName;
    $("profile-email").textContent = user.email || "Signed in";
    $("avatar-letter").textContent = (displayName || user.email || "L").trim().charAt(0).toUpperCase();

    const greetingEl = $("greeting-eyebrow");
    if (greetingEl) {
      greetingEl.textContent = `${getGreetingPrefix()}, ${firstName.toUpperCase()} · CLARITY GOES A LONG WAY`;
    }

    setActiveView(initialView, false);
    if (push) pushRoute("#" + initialView);
    renderWeekDates();
    if (!wasSameUser) {
      loadLatest();
      refreshRoadmapHistory();
    }
  }

  function leaveWorkspace(push = true) {
    currentUser = null;
    sessionUser = null;
    demoMode = false;
    demoActive = false;
    currentPlan = null;
    currentTasks = [];
    roadmapHistory = [];
    taskFilter = "all";
    document.body.classList.remove("view-overview", "view-roadmap", "view-activity", "view-history");
    $("app-shell").hidden = true;
    $("auth-screen").hidden = true;
    $("landing-screen").hidden = false;
    $("goal-input").value = "Help me prepare for a software engineering interview in 7 days. I have 2 hours each evening.";
    $("activity-list").innerHTML =
      '<div class="activity-item"><div class="activity-marker muted">·</div><div><strong>Ready for your first goal</strong><p>Your plan and its changes will appear here, so you always know what happened.</p><small>WAITING FOR INPUT</small></div></div>';
    renderTasks();
    setAuthMode("login", false);
    if (push) pushRoute("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  $("auth-toggle").addEventListener("click", () => setAuthMode(authMode === "login" ? "signup" : "login", true));
  $("tab-login")?.addEventListener("click", () => setAuthMode("login", true));
  $("tab-signup")?.addEventListener("click", () => setAuthMode("signup", true));
  $("auth-back-home")?.addEventListener("click", () => showLandingPage(true));
  $("auth-brand-home")?.addEventListener("click", (e) => {
    e.preventDefault();
    showLandingPage(true);
  });
  $("auth-nav-login")?.addEventListener("click", () => {
    setAuthMode("login", true);
    $("auth-panel")?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => $("auth-email")?.focus(), 200);
  });
  $("auth-nav-signup")?.addEventListener("click", () => {
    setAuthMode("signup", true);
    $("auth-panel")?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => $("auth-name")?.focus(), 200);
  });

  ["landing-login-btn", "hero-login-btn", "pricing-login-btn", "banner-login-btn", "footer-login-btn"].forEach((id) => {
    $(id)?.addEventListener("click", () => openAuthScreen("login", true));
  });

  ["landing-signup-btn", "hero-signup-btn", "pricing-signup-btn", "banner-signup-btn", "footer-signup-btn"].forEach((id) => {
    $(id)?.addEventListener("click", () => openAuthScreen("signup", true));
  });

  ["demo-login-btn", "landing-demo-btn", "pricing-demo-btn", "footer-demo-btn"].forEach((id) => {
    $(id)?.addEventListener("click", () => launchDemoWorkspace("overview", true));
  });

  $("auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = $("auth-submit");
    const name = $("auth-name").value.trim();
    const email = $("auth-email").value.trim();
    const password = $("auth-password").value;

    $("auth-error").textContent = "";

    if (authMode === "signup" && name.length < 2) {
      $("auth-error").textContent = "Please enter your full name (at least 2 characters).";
      $("auth-name").focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      $("auth-error").textContent = "Please enter a valid email address.";
      $("auth-email").focus();
      return;
    }
    if (authMode === "signup" && password.length < 10) {
      $("auth-error").textContent = "Use a password with at least 10 characters.";
      $("auth-password").focus();
      return;
    }
    if (authMode === "login" && !password) {
      $("auth-error").textContent = "Please enter your password.";
      $("auth-password").focus();
      return;
    }

    submit.disabled = true;
    submit.innerHTML = authMode === "signup"
      ? '<span>Creating workspace…</span><span class="button-arrow">◌</span>'
      : '<span>Signing in…</span><span class="button-arrow">◌</span>';

    try {
      demoMode = false;
      const data = await request("/api/auth", { action: authMode, name, email, password });
      if (!data?.user) throw new Error("Authentication response was empty. Please try again.");
      $("auth-password").value = "";
      $("auth-form").reset();
      enterWorkspace(data.user);
      showToast(data.message || "You're signed in.");
    } catch (error) {
      $("auth-error").textContent = error.message;
    } finally {
      submit.disabled = false;
      submit.innerHTML = authMode === "signup"
        ? '<span>Create workspace</span><span class="button-arrow">↗</span>'
        : '<span>Log in to workspace</span><span class="button-arrow">↗</span>';
    }
  });

  async function signOut() {
    if (demoMode) {
      leaveWorkspace();
      showToast("Exited demo workspace.");
      return;
    }
    const button = $("logout-btn");
    button.disabled = true;
    try {
      await request("/api/auth", { action: "logout" });
      leaveWorkspace();
      showToast("You've signed out.");
    } catch (error) {
      showToast(error.message);
    } finally {
      button.disabled = false;
    }
  }

  $("logout-btn").addEventListener("click", signOut);
  $("logout-top").addEventListener("click", signOut);

  function applyRouteFromLocation() {
    const hash = window.location.hash;
    if (hash === "#login" || hash === "#signup") {
      openAuthScreen(hash.slice(1), false);
      return;
    }
    if (hash === "#overview" || hash === "#roadmap" || hash === "#activity" || hash === "#history") {
      const view = hash.slice(1);
      if (sessionUser) {
        demoMode = false;
        enterWorkspace(sessionUser, view, false);
        return;
      }
      if (demoActive) {
        launchDemoWorkspace(view, false);
        return;
      }
      openAuthScreen("login", false);
      pushRoute("#login", true);
      return;
    }
    const landingHashes = new Set(["", "#home", "#landing-hero", "#features", "#how-it-works", "#pricing", "#faq"]);
    if (landingHashes.has(hash)) {
      showLandingPage(false, hash === "" || hash === "#home");
      if (hash && hash !== "#home") {
        document.querySelector(hash)?.scrollIntoView({ behavior: "smooth" });
      }
      return;
    }
    showLandingPage(false, true);
  }

  window.addEventListener("popstate", applyRouteFromLocation);
  window.addEventListener("hashchange", applyRouteFromLocation);

  async function initializeAuth() {
    setAuthMode("login", false);
    applyRouteFromLocation();
    try {
      const response = await fetch("/api/auth", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (data.user) {
        sessionUser = data.user;
        const hash = window.location.hash;
        if (hash === "#overview" || hash === "#roadmap" || hash === "#activity" || hash === "#history") {
          enterWorkspace(data.user, hash.slice(1), false);
        } else if (!hash || hash === "#login" || hash === "#signup") {
          enterWorkspace(data.user, "overview", false);
          pushRoute("#overview", true);
        }
      }
    } catch (_) {
      // Static local preview without serverless API: keep homepage/login ready
    }
  }

  initializeAuth();
})();
