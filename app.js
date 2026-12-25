import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  collection,
  deleteDoc,
  doc,
  getFirestore,
  onSnapshot,
  runTransaction,
  setDoc,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
// Keep the Firebase session across reloads and browser restarts until explicit sign-out.
await setPersistence(auth, browserLocalPersistence);
const db = getFirestore(firebaseApp);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

(() => {
  const app = document.getElementById("app");
  const landingView = document.getElementById("landing");
  const aboutView = document.getElementById("about");
  const contactView = document.getElementById("contact");
  const authView = document.getElementById("auth");
  const dashboardView = document.getElementById("dashboard");
  const goalModal = document.getElementById("goal-modal");
  const googleSignInButton = document.getElementById("google-sign-in");
  const authError = document.getElementById("auth-error");
  const databaseError = document.getElementById("database-error");
  const calendarPopover = document.getElementById("calendar-popover");
  const calendarToggle = document.querySelector("[data-calendar-toggle]");
  const calendarDismiss = document.querySelector("[data-calendar-dismiss]");
  const toast = document.getElementById("toast");
  const goalForm = document.getElementById("goal-form");
  const goalList = document.getElementById("goal-list");
  const emptyState = document.getElementById("empty-state");
  const calendarDays = document.getElementById("calendar-days");
  const THEME_KEY = "goalnote-theme-v1";
  const categoryIcons = { Wellbeing: "♡", Learning: "▤", Movement: "↗", Mindfulness: "☾", Creative: "✎", Personal: "✳" };
  let activeFilter = "all";
  let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let selectedCalendarDate = new Date();
  let toastTimer;
  let deferredInstallPrompt = null;
  const installButtons = [...document.querySelectorAll("[data-install-app]")];

  function isStandalone() {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  }

  function updateInstallButtons() {
    const showInstall = !isStandalone() && (Boolean(deferredInstallPrompt) || /iPhone|iPad|iPod/i.test(navigator.userAgent));
    installButtons.forEach((button) => {
      button.hidden = !showInstall;
      button.textContent = deferredInstallPrompt ? "↓ Install app" : "＋ Add to Home Screen";
    });
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    updateInstallButtons();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    updateInstallButtons();
    showToast("GoalNote has been installed. Welcome!");
  });

  installButtons.forEach((button) => button.addEventListener("click", async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      updateInstallButtons();
      return;
    }
    showToast("To install, tap your browser's Share or menu button, then choose Add to Home Screen.");
  }));

  updateInstallButtons();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./service-worker.js").catch((error) => {
        console.warn("GoalNote offline support could not be enabled.", error);
      });
    });
  }

  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) {
      console.error(`Unable to read ${key} from local storage.`, error);
      return fallback;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.error(`Unable to save ${key} to local storage.`, error);
      showToast("Your browser couldn't save this change. Check your storage settings.");
    }
  }

  let goals = [];
  let firebaseUser = null;
  let unsubscribeGoals = null;
  const pendingGoalIds = new Set();
  const savedTheme = readStorage(THEME_KEY, "yuno");
  setTheme(savedTheme === "asta" ? "asta" : "yuno");

  function setTheme(theme) {
    app.dataset.theme = theme;
    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
      const label = button.querySelector(".theme-switch-label");
      const icon = button.querySelector(".theme-switch-icon");
      const nextTheme = theme === "yuno" ? "Asta" : "Yuno";
      if (label) label.textContent = `${theme === "yuno" ? "Yuno" : "Asta"} mode`;
      if (icon) icon.textContent = theme === "yuno" ? "☼" : "☾";
      button.setAttribute("aria-label", `Switch to ${nextTheme} ${nextTheme === "Asta" ? "dark" : "light"} theme`);
    });
    document.querySelector('meta[name="theme-color"]').content = theme === "yuno" ? "#f5f6f1" : "#151413";
    save(THEME_KEY, theme);
  }

  function showView(name) {
    landingView.classList.toggle("hidden", name !== "landing");
    aboutView.classList.toggle("hidden", name !== "about");
    contactView.classList.toggle("hidden", name !== "contact");
    authView.classList.toggle("hidden", name !== "auth");
    dashboardView.classList.toggle("hidden", name !== "dashboard");
    app.dataset.view = name;
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (name === "dashboard") renderDashboard();
  }

  function syncAccountButtons(user) {
    document.querySelectorAll("[data-open-auth]").forEach((button) => {
      if (user) {
        button.dataset.authenticated = "true";
        const small = button.querySelector("small");
        if (small) small.textContent = "Dashboard";
        else button.innerHTML = 'Dashboard <span aria-hidden="true">↗</span>';
        button.setAttribute("aria-label", "Open your dashboard");
      } else {
        delete button.dataset.authenticated;
        const small = button.querySelector("small");
        if (small) small.textContent = "Account";
        else button.innerHTML = 'Sign in <span aria-hidden="true">↗</span>';
        button.setAttribute("aria-label", "Sign in to GoalNote");
      }
    });
    document.querySelectorAll("[data-open-auth]").forEach((button) => {
      button.title = user ? "Open dashboard" : "Sign in";
    });
  }

  function navigatePage(name) {
    const hash = name === "landing" ? "#welcome" : `#${name}`;
    if (window.location.hash !== hash) window.history.pushState({ view: name }, "", hash);
    showView(name);
  }

  function showPageFromHash() {
    const page = window.location.hash.slice(1);
    if (page === "about" || page === "contact") showView(page);
    else if (page === "dashboard" || page === "overview" || page === "goals") {
      if (auth.currentUser) showView("dashboard");
      else showView("landing");
    } else {
      // Welcome is a public page. Showing it never calls Firebase signOut().
      showView("landing");
    }
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2800);
  }

  function setAuthError(message) {
    authError.textContent = message;
    authError.classList.toggle("hidden", !message);
  }

  function setDatabaseError(message) {
    databaseError.textContent = message;
    databaseError.classList.toggle("hidden", !message);
  }

  function firestoreErrorMessage(error, action) {
    console.error(`Unable to ${action}.`, error);
    if (error.code === "permission-denied") {
      return "GoalNote could not access Firestore. Replace the deny-all rules with firestore.rules, deploy them, then reload GoalNote.";
    }
    return `Couldn't ${action}. Check your connection and try again.`;
  }

  function authErrorMessage(error) {
    if (error.code === "auth/unauthorized-domain") {
      return "This website domain is not authorized for Google sign-in. Add it under Firebase Console → Authentication → Settings → Authorized domains.";
    }
    if (error.code === "auth/popup-blocked") {
      return "Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.";
    }
    if (error.code === "auth/popup-closed-by-user") {
      return "Google sign-in was closed before it finished. Try again when you're ready.";
    }
    console.error("Google sign-in failed.", error);
    return "Google sign-in couldn't be completed. Please try again.";
  }

  function startOfPeriod(date, frequency) {
    const result = new Date(date);
    result.setHours(0, 0, 0, 0);
    if (frequency === "weekly") {
      const day = result.getDay();
      result.setDate(result.getDate() - ((day + 6) % 7));
    } else if (frequency === "monthly") {
      result.setDate(1);
    }
    return result;
  }

  function periodProgress(goal, now) {
    const start = startOfPeriod(now, goal.frequency);
    return (goal.entries || []).filter((entry) => new Date(entry.date) >= start).reduce((sum, entry) => sum + entry.amount, 0);
  }

  function prettyNumber(value) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function relativeTime(date) {
    const diff = Date.now() - new Date(date).getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return days === 1 ? "Yesterday" : `${days}d ago`;
  }

  function renderGoals() {
    const visibleGoals = goals.filter((goal) => activeFilter === "all" || goal.frequency === activeFilter);
    goalList.innerHTML = visibleGoals.map((goal) => {
      const progress = periodProgress(goal, new Date());
      const percent = Math.min(100, Math.round((progress / goal.target) * 100));
      const complete = percent >= 100;
      const completedLabel = { daily: "Done today ✓", weekly: "Done this week ✓", monthly: "Done this month ✓" }[goal.frequency] || "Done ✓";
      return `<article class="goal-item" data-goal-id="${escapeHtml(goal.id)}">
        <span class="goal-icon" data-category="${escapeHtml(goal.category)}" aria-hidden="true">${categoryIcons[goal.category] || "✳"}</span>
        <div class="goal-detail">
          <div class="goal-title-row"><strong class="goal-title">${escapeHtml(goal.title)}</strong><span class="goal-category">${escapeHtml(goal.category)}</span></div>
          <div class="goal-meta"><div class="goal-track" role="progressbar" aria-label="${escapeHtml(goal.title)} progress" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><div class="goal-track-fill" style="width:${percent}%"></div></div><span class="goal-progress-text">${prettyNumber(progress)} / ${prettyNumber(goal.target)} check-ins</span></div>
          <span class="goal-frequency">${escapeHtml(goal.frequency)} goal</span>
        </div>
        <div class="goal-controls"><button class="log-goal-button" type="button" data-log-goal="${escapeHtml(goal.id)}" ${complete || pendingGoalIds.has(goal.id) ? "disabled" : ""}>${complete ? completedLabel : pendingGoalIds.has(goal.id) ? "Saving…" : "+ Check in"}</button>${progress > 0 ? `<button class="log-goal-button" type="button" data-uncheck-goal="${escapeHtml(goal.id)}" ${pendingGoalIds.has(goal.id) ? "disabled" : ""} aria-label="Undo last check-in for ${escapeHtml(goal.title)}">Undo</button>` : ""}<button class="goal-menu" type="button" data-delete-goal="${escapeHtml(goal.id)}" aria-label="Delete ${escapeHtml(goal.title)}">···</button></div>
      </article>`;
    }).join("");
    emptyState.classList.toggle("visible", goals.length === 0);
    goalList.classList.toggle("hidden", goals.length === 0 || visibleGoals.length === 0);
    if (goals.length && visibleGoals.length === 0) {
      goalList.innerHTML = `<p class="activity-empty">No ${escapeHtml(activeFilter)} goals just yet. Add one to get started.</p>`;
      goalList.classList.remove("hidden");
    }
    document.getElementById("all-count").textContent = String(goals.length);
    document.getElementById("nav-goal-count").textContent = String(goals.length);
  }

  function renderChart() {
    const chart = document.getElementById("week-chart");
    const today = new Date();
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today);
      date.setHours(0, 0, 0, 0);
      date.setDate(today.getDate() - (6 - index));
      return date;
    });
    const counts = days.map((date) => goals.reduce((sum, goal) => sum + (goal.entries || []).filter((entry) => {
      const entryDate = new Date(entry.date);
      return entryDate.getFullYear() === date.getFullYear() && entryDate.getMonth() === date.getMonth() && entryDate.getDate() === date.getDate();
    }).length, 0));
    const max = Math.max(3, ...counts);
    chart.innerHTML = days.map((date, index) => {
      const height = counts[index] ? Math.max(12, Math.round((counts[index] / max) * 100)) : 3;
      const dayLabel = date.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2);
      const isToday = index === 6;
      return `<div class="chart-day ${isToday ? "today" : ""}" aria-label="${date.toLocaleDateString()}: ${counts[index]} check-ins"><div class="chart-bar-wrap"><div class="chart-bar" style="height:${height}%"></div></div><span class="chart-label">${dayLabel}</span></div>`;
    }).join("");
  }

  function localDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function renderCalendar() {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    document.getElementById("calendar-month").textContent = calendarMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = Array.from({ length: offset }, () => '<span class="calendar-blank" aria-hidden="true"></span>');
    const today = localDateKey(new Date());
    const selected = localDateKey(selectedCalendarDate);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day);
      const key = localDateKey(date);
      const dayEntries = goals.flatMap((goal) => (goal.entries || []).filter((entry) => localDateKey(new Date(entry.date)) === key).map(() => goal.id));
      const classes = ["calendar-day"];
      if (key === today) classes.push("today");
      if (key === selected) classes.push("selected");
      if (dayEntries.length) classes.push("has-checkins");
      cells.push(`<button type="button" class="${classes.join(" ")}" data-calendar-date="${key}" aria-label="${date.toLocaleDateString()}: ${dayEntries.length} check-ins"><span>${day}</span>${dayEntries.length ? '<i aria-hidden="true"></i>' : ""}</button>`);
    }
    calendarDays.innerHTML = cells.join("");
    const selectedEntries = goals.flatMap((goal) => (goal.entries || []).filter((entry) => localDateKey(new Date(entry.date)) === selected).map((entry) => ({ title: goal.title, date: entry.date })));
    const selectedLabel = selectedCalendarDate.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const selection = document.getElementById("calendar-selection");
    selection.textContent = selectedEntries.length
      ? `${selectedLabel} · ${selectedEntries.length} ${selectedEntries.length === 1 ? "check-in" : "check-ins"}: ${selectedEntries.map((entry) => entry.title).join(", ")}`
      : `${selectedLabel} · No check-ins`;
  }

  function renderActivity() {
    const activityList = document.getElementById("activity-list");
    const entries = goals.flatMap((goal) => (goal.entries || []).map((entry) => ({ ...entry, title: goal.title }))).sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 4);
    if (!entries.length) {
      activityList.innerHTML = '<p class="activity-empty">Your check-ins will show up here. Every little win matters.</p>';
      return;
    }
    activityList.innerHTML = entries.map((entry) => `<div class="activity-item"><span class="activity-check">✓</span><span class="activity-info"><strong>${escapeHtml(entry.title)}</strong><small>Goal checked off</small></span><span class="activity-time">${relativeTime(entry.date)}</span></div>`).join("");
  }

  function renderDashboard() {
    const name = firebaseUser
      ? (firebaseUser.displayName || (firebaseUser.email ? firebaseUser.email.split("@")[0] : "friend"))
      : "friend";
    const hour = new Date().getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    document.getElementById("greeting-name").textContent = name.split(/\s+/)[0];
    document.getElementById("dashboard-title").setAttribute("aria-label", `${greeting}, ${name.split(/\s+/)[0]}`);
    document.getElementById("dashboard-title").childNodes[0].textContent = `${greeting}, `;
    document.getElementById("today-label").textContent = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    document.getElementById("stat-total").textContent = String(goals.length);

    const now = new Date();
    const weekStart = startOfPeriod(now, "weekly");
    const completedThisWeek = goals.reduce((sum, goal) => sum + (goal.entries || []).filter((entry) => (
      new Date(entry.date) >= weekStart && periodProgressAtEntry(goal, entry)
    )).length, 0);
    document.getElementById("stat-completed").textContent = String(completedThisWeek);
    const onTrack = goals.filter((goal) => periodProgress(goal, now) >= goal.target).length;
    const consistency = goals.length ? Math.round((onTrack / goals.length) * 100) : 0;
    document.getElementById("stat-consistency").innerHTML = `${consistency}<span class="stat-percent">%</span>`;
    document.getElementById("stat-active-copy").textContent = goals.length ? `${goals.length} ${goals.length === 1 ? "goal" : "goals"} in your corner` : "Your journey starts here";
    document.getElementById("stat-consistency-copy").textContent = goals.length ? `${onTrack} of ${goals.length} goals on track` : "One check-in at a time";
    renderGoals();
    renderChart();
    renderCalendar();
    renderActivity();
  }

  function periodProgressAtEntry(goal, entry) {
    const entryDate = new Date(entry.date);
    const start = startOfPeriod(entryDate, goal.frequency);
    const priorProgress = (goal.entries || []).filter((candidate) => {
      const when = new Date(candidate.date);
      return candidate !== entry && when >= start && when < entryDate;
    }).reduce((sum, candidate) => sum + candidate.amount, 0);
    return priorProgress < goal.target && priorProgress + entry.amount >= goal.target;
  }

  function openGoalModal() {
    if (!firebaseUser) {
      showView("auth");
      return;
    }
    const categories = [...new Set(goals.map((goal) => goal.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    document.getElementById("category-suggestions").innerHTML = categories
      .map((category) => `<option value="${escapeHtml(category)}"></option>`)
      .join("");
    goalModal.classList.remove("hidden");
    document.getElementById("goal-title").focus();
  }

  function closeGoalModal() {
    goalModal.classList.add("hidden");
  }

  function closeCalendar() {
    calendarPopover.classList.add("hidden");
    calendarToggle.setAttribute("aria-expanded", "false");
    calendarDismiss.classList.add("hidden");
  }

  document.querySelectorAll("[data-open-auth]").forEach((button) => button.addEventListener("click", () => {
    if (auth.currentUser) navigatePage("dashboard");
    else showView("auth");
  }));
  document.querySelectorAll("[data-back-home], [data-home], [data-dashboard-home]").forEach((element) => element.addEventListener("click", (event) => {
    event.preventDefault();
    navigatePage("landing");
  }));
  document.querySelectorAll("[data-page]").forEach((link) => link.addEventListener("click", (event) => {
    event.preventDefault();
    navigatePage(link.dataset.page);
  }));
  document.querySelectorAll("[data-dash-mobile]").forEach((button) => button.addEventListener("click", () => {
    const target = button.dataset.dashMobile;
    if (target === "goals") {
      document.getElementById("goals").scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (target === "rhythm") {
      document.querySelector(".rhythm-panel").scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      // The dashboard's mobile Home item returns to the welcome page without signing out.
      navigatePage("landing");
    }
  }));
  window.addEventListener("popstate", showPageFromHash);
  document.querySelectorAll("[data-theme-toggle]").forEach((button) => button.addEventListener("click", () => setTheme(app.dataset.theme === "yuno" ? "asta" : "yuno")));

  googleSignInButton.addEventListener("click", async () => {
    setAuthError("");
    googleSignInButton.disabled = true;
    googleSignInButton.setAttribute("aria-busy", "true");

    try {
      // Try a popup on mobile as well as desktop. Redirect OAuth can loop on
      // mobile browsers that restrict cross-site storage for Firebase's
      // auth domain. A redirect remains the fallback when popups are blocked.
      const credential = await signInWithPopup(auth, googleProvider);
      if (credential?.user) {
        firebaseUser = credential.user;
        navigatePage("dashboard");
      }
    } catch (error) {
      // If the browser blocks a popup, continue with the redirect flow.
      if (error?.code === "auth/popup-blocked" || error?.code === "auth/cancelled-popup-request") {
        try {
          // Prevent the initial signed-out auth callback after the redirect
          // returns from navigating away from the pending auth flow.
          try { sessionStorage.setItem("goalnote-google-redirect-pending", "1"); } catch {}
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError) {
          try { sessionStorage.removeItem("goalnote-google-redirect-pending"); } catch {}
          setAuthError(authErrorMessage(redirectError));
        }
      } else {
        setAuthError(authErrorMessage(error));
      }
    } finally {
      googleSignInButton.disabled = false;
      googleSignInButton.removeAttribute("aria-busy");
    }
  });

  // Complete any Google sign-in started before the page redirected away.
  getRedirectResult(auth).then((result) => {
    try { sessionStorage.removeItem("goalnote-google-redirect-pending"); } catch {}
    if (result?.user || auth.currentUser) {
      firebaseUser = result?.user || auth.currentUser;
      navigatePage("dashboard");
    }
  }).catch((error) => {
    try { sessionStorage.removeItem("goalnote-google-redirect-pending"); } catch {}
    console.error("Google redirect sign-in failed.", error);
    setAuthError(authErrorMessage(error));
  });

  document.querySelectorAll("[data-open-goal]").forEach((button) => button.addEventListener("click", openGoalModal));
  document.querySelectorAll("[data-close-modal]").forEach((button) => button.addEventListener("click", closeGoalModal));
  goalModal.addEventListener("click", (event) => {
    if (event.target === goalModal) closeGoalModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeGoalModal();
      closeCalendar();
    }
  });

  goalForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!firebaseUser) {
      showView("auth");
      return;
    }
    const formData = new FormData(goalForm);
    const title = String(formData.get("title")).trim();
    const category = String(formData.get("category")).trim();
    if (!title || !category) {
      showToast("Add a goal name and your own category.");
      return;
    }
    const signedInUser = firebaseUser;
    const submitButton = goalForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    try {
      const goalRef = doc(collection(db, "users", signedInUser.uid, "goals"));
      await setDoc(goalRef, {
        title,
        frequency: String(formData.get("frequency")),
        target: 1,
        unit: "check-ins",
        category,
        entries: [],
        createdAt: new Date().toISOString(),
      });
      goalForm.reset();
      closeGoalModal();
      activeFilter = "all";
      document.querySelectorAll(".filter-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.filter === "all"));
      showToast("A new goal is growing. You’ve got this!");
    } catch (error) {
      showToast(firestoreErrorMessage(error, "save this goal"));
    } finally {
      submitButton.disabled = false;
    }
  });

  document.querySelectorAll(".filter-tab").forEach((tab) => tab.addEventListener("click", () => {
    activeFilter = tab.dataset.filter;
    document.querySelectorAll(".filter-tab").forEach((item) => item.classList.toggle("active", item === tab));
    renderGoals();
  }));

  goalList.addEventListener("click", async (event) => {
    const logButton = event.target.closest("[data-log-goal]");
    const deleteButton = event.target.closest("[data-delete-goal]");
    const undoButton = event.target.closest("[data-uncheck-goal]");
    if (undoButton && !undoButton.disabled) {
      const goal = goals.find((item) => item.id === undoButton.dataset.uncheckGoal);
      if (!goal || !firebaseUser || pendingGoalIds.has(goal.id)) return;
      pendingGoalIds.add(goal.id);
      renderGoals();
      const goalRef = doc(db, "users", firebaseUser.uid, "goals", goal.id);
      try {
        const removed = await runTransaction(db, async (transaction) => {
          const snapshot = await transaction.get(goalRef);
          if (!snapshot.exists()) throw new Error("This goal no longer exists.");
          const data = snapshot.data();
          const entries = Array.isArray(data.entries) ? [...data.entries] : [];
          const start = startOfPeriod(new Date(), data.frequency);
          let latest = -1;
          entries.forEach((item, index) => {
            if (new Date(item.date) >= start && (latest < 0 || new Date(item.date) > new Date(entries[latest].date))) latest = index;
          });
          if (latest < 0) return false;
          entries.splice(latest, 1);
          transaction.update(goalRef, { entries });
          return true;
        });
        showToast(removed ? "Check-in removed." : "There's no check-in to undo for this period.");
      } catch (error) {
        showToast(firestoreErrorMessage(error, "undo this check-in"));
      } finally {
        pendingGoalIds.delete(goal.id);
        renderDashboard();
      }
    }
    if (logButton && !logButton.disabled) {
      const goal = goals.find((item) => item.id === logButton.dataset.logGoal);
      if (!goal || !firebaseUser || pendingGoalIds.has(goal.id)) return;
      pendingGoalIds.add(goal.id);
      renderGoals();
      const signedInUser = firebaseUser;
      const goalRef = doc(db, "users", signedInUser.uid, "goals", goal.id);
      const entry = { date: new Date().toISOString(), amount: 1 };
      try {
        const saved = await runTransaction(db, async (transaction) => {
          const snapshot = await transaction.get(goalRef);
          if (!snapshot.exists()) throw new Error("This goal no longer exists.");
          const data = snapshot.data();
          const currentGoal = {
            ...data,
            target: Number(data.target) > 0 ? Number(data.target) : 1,
            entries: Array.isArray(data.entries) ? data.entries : [],
          };
          if (periodProgress(currentGoal, new Date()) >= currentGoal.target) return false;
          transaction.update(goalRef, { entries: [...currentGoal.entries, entry] });
          return true;
        });
        showToast(saved ? "Check-in saved. That’s another little win!" : "This goal is already checked off for this period.");
      } catch (error) {
        showToast(firestoreErrorMessage(error, "save this check-in"));
      } finally {
        pendingGoalIds.delete(goal.id);
        renderDashboard();
      }
    }
    if (deleteButton) {
      const goal = goals.find((item) => item.id === deleteButton.dataset.deleteGoal);
      if (!goal || !firebaseUser) return;
      if (!window.confirm(`Remove "${goal.title}" and its check-in history?`)) return;
      const signedInUser = firebaseUser;
      deleteButton.disabled = true;
      try {
        await deleteDoc(doc(db, "users", signedInUser.uid, "goals", goal.id));
        showToast("Goal removed.");
      } catch (error) {
        showToast(firestoreErrorMessage(error, "remove this goal"));
        deleteButton.disabled = false;
      }
    }
  });

  document.querySelectorAll("[data-dash-nav]").forEach((link) => link.addEventListener("click", (event) => {
    event.preventDefault();
    const isGoals = link.dataset.dashNav === "goals";
    document.querySelectorAll("[data-dash-nav]").forEach((item) => item.classList.toggle("active", item === link));
    if (isGoals) document.getElementById("goals").scrollIntoView({ behavior: "smooth", block: "start" });
    else window.scrollTo({ top: 0, behavior: "smooth" });
  }));

  document.querySelectorAll("[data-calendar-shift]").forEach((button) => button.addEventListener("click", () => {
    calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + Number(button.dataset.calendarShift), 1);
    selectedCalendarDate = new Date(calendarMonth);
    renderCalendar();
  }));
  calendarToggle.addEventListener("click", () => {
    const opening = calendarPopover.classList.contains("hidden");
    calendarPopover.classList.toggle("hidden", !opening);
    calendarToggle.setAttribute("aria-expanded", String(opening));
    calendarDismiss.classList.toggle("hidden", !opening);
    if (opening) renderCalendar();
  });
  document.addEventListener("click", (event) => {
    if (!calendarPopover.contains(event.target) && !calendarToggle.contains(event.target)) {
      closeCalendar();
    }
  });
  calendarDismiss.addEventListener("click", closeCalendar);
  calendarDays.addEventListener("click", (event) => {
    const dayButton = event.target.closest("[data-calendar-date]");
    if (!dayButton) return;
    const [year, month, day] = dayButton.dataset.calendarDate.split("-").map(Number);
    selectedCalendarDate = new Date(year, month - 1, day);
    renderCalendar();
  });

  document.querySelectorAll("[data-sign-out]").forEach((button) => button.addEventListener("click", async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Unable to sign out.", error);
      showToast("Couldn't sign out. Please try again.");
    }
  }));

  let authStateInitialized = false;
  onAuthStateChanged(auth, (authenticatedUser) => {
    const wasInitialized = authStateInitialized;
    authStateInitialized = true;

    if (unsubscribeGoals) {
      unsubscribeGoals();
      unsubscribeGoals = null;
    }
    firebaseUser = authenticatedUser;
    goals = [];
    pendingGoalIds.clear();
    setDatabaseError("");
    syncAccountButtons(authenticatedUser);

    if (!authenticatedUser) {
      // The redirect flow may briefly report a signed-out state while its
      // result is being restored. Keep the auth screen in place until it settles.
      let redirectPending = false;
      try { redirectPending = sessionStorage.getItem("goalnote-google-redirect-pending") === "1"; } catch {}
      if (!redirectPending && (app.dataset.view === "dashboard" || app.dataset.view === "auth")) {
        navigatePage("landing");
      }
      return;
    }

    if (!wasInitialized) {
      // On initial page load, respect the page the user intentionally opened.
      const requestedPage = window.location.hash.slice(1);
      if (requestedPage === "dashboard" || requestedPage === "overview" || requestedPage === "goals") {
        showView("dashboard");
      } else if (requestedPage === "about" || requestedPage === "contact") {
        showView(requestedPage);
      } else {
        showView("landing");
      }
    } else {
      // A new successful sign-in always lands in the dashboard.
      navigatePage("dashboard");
    }

    const userGoals = collection(db, "users", authenticatedUser.uid, "goals");
    unsubscribeGoals = onSnapshot(userGoals, (snapshot) => {
      goals = snapshot.docs.map((goalDocument) => {
        const data = goalDocument.data();
        return {
          ...data,
          id: goalDocument.id,
          target: Number(data.target) > 0 ? Number(data.target) : 1,
          category: data.category || "General",
          entries: Array.isArray(data.entries) ? data.entries : [],
        };
      });
      setDatabaseError("");
      renderDashboard();
    }, (error) => {
      setDatabaseError(firestoreErrorMessage(error, "load your goals"));
    });
  }, (error) => {
    setAuthError(authErrorMessage(error));
  });

  const todayLabel = document.getElementById("today-label");
  if (todayLabel) todayLabel.textContent = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  syncAccountButtons(auth.currentUser);
  showPageFromHash();
})();
