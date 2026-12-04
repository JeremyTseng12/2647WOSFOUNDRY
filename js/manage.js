/* ============================================================
   2647 WOS FOUNDRY v3.0 - 管理員後台控制邏輯 (manage.js)
   ============================================================ */

const GAS_URL =
  "https://script.google.com/macros/s/AKfycbx-4xvziaIiJArAbvVuMaMx4s5ZQ-JETLAu-rSC1j-9n-FS6fDJjvh4HbqjzPwrc4hY/exec";

let currentUser = null;
let historyCache = [];
let formsCache = [];

let currentViewingFormId = "";
let currentViewingFormTitle = "";
let currentSignupsCache = [];
let activeSignupLegion = "LegionA";
let operationMode = "pre"; // "pre" 或 "post"

window.addEventListener("DOMContentLoaded", () => {
  bindStaticEvents();

  const savedUser = sessionStorage.getItem("wos_admin_user");
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    initDashboard();
  }
});

function bindStaticEvents() {
  // 登入與登出
  document
    .getElementById("adminLoginForm")
    ?.addEventListener("submit", handleAdminLogin);
  document
    .getElementById("btnLogout")
    ?.addEventListener("click", handleLogout);

  // 主分頁切換
  document.querySelectorAll(".sub-nav .tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-tab");
      document
        .querySelectorAll(".tab-panel")
        .forEach((p) => p.classList.remove("active"));
      document
        .querySelectorAll(".sub-nav .tab-btn")
        .forEach((b) => b.classList.remove("active"));
      document.getElementById(targetId)?.classList.add("active");
      btn.classList.add("active");
    });
  });

  // 重新整理按鈕
  document
    .getElementById("btnRefreshHistory")
    ?.addEventListener("click", loadHistoryData);
  document
    .getElementById("btnRefreshForms")
    ?.addEventListener("click", loadFormsData);
  document
    .getElementById("btnRefreshSignups")
    ?.addEventListener("click", reloadCurrentSignups);

  // 新增報名表單 Modal
  document
    .getElementById("btnOpenCreateModal")
    ?.addEventListener("click", () => {
      document.getElementById("createFormModal").style.display = "flex";
    });
  document
    .getElementById("btnCloseCreateModal")
    ?.addEventListener("click", () => {
      document.getElementById("createFormModal").style.display = "none";
    });
  document
    .getElementById("createSignupForm")
    ?.addEventListener("submit", handleCreateForm);

  // 軍團 1 / 軍團 2 子分頁
  document
    .getElementById("subtabLegionA")
    ?.addEventListener("click", () => switchSignupLegion("LegionA"));
  document
    .getElementById("subtabLegionB")
    ?.addEventListener("click", () => switchSignupLegion("LegionB"));

  // 戰前 / 戰後拉桿切換
  document
    .getElementById("operationModeToggle")
    ?.addEventListener("change", (e) => {
      setOperationMode(e.target.checked ? "post" : "pre");
    });
  document
    .getElementById("lblModePre")
    ?.addEventListener("click", () => setOperationMode("pre"));
  document
    .getElementById("lblModePost")
    ?.addEventListener("click", () => setOperationMode("post"));

  // 帳號管理
  document
    .getElementById("createAccountForm")
    ?.addEventListener("submit", handleCreateAccount);
}

// 處理管理員登入（同時相容 password 與 passkey 欄位）
async function handleAdminLogin(e) {
  e.preventDefault();
  const account = document.getElementById("loginAccount").value.trim();
  const password = document.getElementById("loginPassword").value.trim();
  const errEl = document.getElementById("loginErrorMsg");
  const btn = document.getElementById("btnLoginSubmit");

  if (errEl) errEl.textContent = "";
  if (btn) {
    btn.disabled = true;
    btn.textContent = "驗證中...";
  }

  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "login",
        account: account,
        password: password,
        passkey: password,
      }),
    });
    const result = await response.json();

    if (result.status === "success") {
      currentUser = result.user || {
        account: result.account || account,
        displayName: result.displayName || account,
        role: result.role || "R4",
      };
      sessionStorage.setItem("wos_admin_user", JSON.stringify(currentUser));
      initDashboard();
    } else {
      const msg = result.message || "帳號或密碼錯誤";
      if (errEl) errEl.textContent = msg;
      else alert(msg);
    }
  } catch (err) {
    const msg = "連線失敗，請檢查網路或 GAS 部署狀態";
    if (errEl) errEl.textContent = msg;
    else alert(msg);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "登入系統";
    }
  }
}

function handleLogout() {
  sessionStorage.removeItem("wos_admin_user");
  location.reload();
}

function initDashboard() {
  const loginBox = document.getElementById("loginContainer");
  const dashBox = document.getElementById("dashboardWrapper");
  if (loginBox) loginBox.style.display = "none";
  if (dashBox) dashBox.style.display = "block";

  const userNameEl = document.getElementById("navUserName");
  const userRoleEl = document.getElementById("navUserRole");
  if (userNameEl) userNameEl.textContent = currentUser.displayName || currentUser.account;
  if (userRoleEl) userRoleEl.textContent = currentUser.role || "R4";

  if (currentUser.role !== "R5") {
    const navAcc = document.getElementById("navAccountsBtn");
    if (navAcc) navAcc.style.display = "none";
  }

  loadHistoryData();
  loadFormsData();
  if (currentUser.role === "R5") {
    loadAccountsData();
  }
}

/* ================= 1. 歷史分配紀錄管理 ================= */
async function loadHistoryData() {
  const tbody = document.getElementById("historyTableBody");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="7" class="text-center">資料載入中...</td></tr>`;

  try {
    const response = await fetch(
      `${GAS_URL}?action=getHistory&includeDeleted=true&t=${Date.now()}`
    );
    const result = await response.json();

    if (result.status === "success" || result.history) {
      historyCache = result.history || [];
      const statEl = document.getElementById("statTotalRecords");
      if (statEl) {
        statEl.textContent = historyCache.filter((h) => h.status !== "deleted").length;
      }

      if (historyCache.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center">目前無任何紀錄</td></tr>`;
        return;
      }

      const sortedRows = [...historyCache].sort((a, b) => b.rowIndex - a.rowIndex);

      tbody.innerHTML = sortedRows
        .map((item) => {
          const legionText =
            item.activeLegion === "LegionB" ? "⚔️ 軍團 2" : "🛡️ 軍團 1";

          return `
            <tr>
              <td>${item.rowIndex}</td>
              <td>${item.updateTime || "-"}</td>
              <td><strong>${item.title || "無標題"}</strong></td>
              <td>${legionText}</td>
              <td>${item.author || "指揮官"}</td>
              <td>
                <span class="status-badge ${item.status === "deleted" ? "status-deleted" : "status-active"}">
                  ${item.status === "deleted" ? "停用" : "正常"}
                </span>
              </td>
              <td>
                ${
                  item.status === "deleted"
                    ? `<button type="button" class="btn-secondary" onclick="changeRecordStatus(${item.rowIndex}, 'restoreRecord')">還原</button>`
                    : `<button type="button" class="btn-danger" onclick="changeRecordStatus(${item.rowIndex}, 'deleteRecord')">停用</button>`
                }
              </td>
            </tr>
          `;
        })
        .join("");
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center">讀取失敗</td></tr>`;
  }
}

async function changeRecordStatus(rowIndex, actionType) {
  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: actionType,
        rowIndex: rowIndex,
        operatorRole: currentUser.role,
      }),
    });
    const result = await response.json();
    if (result.status === "success") {
      loadHistoryData();
    } else {
      alert(result.message || "操作失敗");
    }
  } catch (err) {
    alert("連線錯誤");
  }
}

/* ================= 2. 戰前報名表單與點名管理 ================= */
async function handleCreateForm(e) {
  e.preventDefault();
  const title = document.getElementById("newFormTitle").value.trim();
  const rawDeadline = document.getElementById("newFormDeadline").value;
  const deadline = rawDeadline ? new Date(rawDeadline).toISOString() : "";

  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "createSignupForm",
        title: title,
        deadline: deadline,
        creator: currentUser.account,
      }),
    });
    const result = await response.json();
    if (result.status === "success") {
      alert("報名表單建立成功！");
      document.getElementById("createSignupForm").reset();
      document.getElementById("createFormModal").style.display = "none";
      loadFormsData();
    } else {
      alert(result.message || "建立失敗");
    }
  } catch (err) {
    alert("連線錯誤");
  }
}

async function loadFormsData() {
  const tbody = document.getElementById("formsTableBody");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="5" class="text-center">表單載入中...</td></tr>`;

  try {
    const response = await fetch(
      `${GAS_URL}?action=getSignupForms&t=${Date.now()}`
    );
    const result = await response.json();

    if (result.status === "success") {
      formsCache = result.forms || [];
      const statOpenEl = document.getElementById("statOpenForms");
      if (statOpenEl) {
        statOpenEl.textContent = formsCache.filter((f) => f.status === "open").length;
      }

      if (formsCache.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center">尚未建立任何報名表單</td></tr>`;
        return;
      }

      const baseUrl = window.location.href.substring(
        0,
        window.location.href.lastIndexOf("/")
      );

      tbody.innerHTML = formsCache
        .slice()
        .reverse()
        .map((f) => {
          const shareUrl = `${baseUrl}/signup?formId=${f.formId}`;
          const dObj = new Date(f.deadline);
          const dlText = !isNaN(dObj.getTime())
            ? dObj.toLocaleString("zh-TW", { hour12: false })
            : String(f.deadline || "-");

          return `
            <tr>
              <td><strong>${f.title}</strong></td>
              <td>${dlText}</td>
              <td>${f.count} 人</td>
              <td>
                <span class="status-badge ${f.status === "open" ? "status-active" : "status-deleted"}">
                  ${f.status === "open" ? "開放中" : "已關閉"}
                </span>
              </td>
              <td>
                <div class="action-btn-group">
                  <button type="button" class="btn-primary" onclick="copyShareLink('${shareUrl}')">複製連結</button>
                  <button type="button" class="btn-secondary" onclick="viewSignups('${f.formId}', '${f.title.replace(/'/g, "\\'")}')">檢視與點名</button>
                  ${
                    f.status === "open"
                      ? `<button type="button" class="btn-danger" onclick="toggleFormStatus('${f.formId}', 'closed')">關閉</button>`
                      : `<button type="button" class="btn-secondary" onclick="toggleFormStatus('${f.formId}', 'open')">重開</button>`
                  }
                </div>
              </td>
            </tr>
          `;
        })
        .join("");
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center">讀取失敗</td></tr>`;
  }
}

function copyShareLink(url) {
  navigator.clipboard.writeText(url).then(() => {
    alert("已複製報名專屬連結：\n" + url);
  });
}

async function toggleFormStatus(formId, newStatus) {
  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "toggleFormStatus",
        formId: formId,
        status: newStatus,
      }),
    });
    const result = await response.json();
    if (result.status === "success") {
      loadFormsData();
    }
  } catch (err) {
    alert("操作失敗");
  }
}

async function viewSignups(formId, title) {
  currentViewingFormId = formId;
  currentViewingFormTitle = title;

  const section = document.getElementById("signupDetailSection");
  if (section) section.style.display = "block";
  const titleEl = document.getElementById("signupDetailTitle");
  if (titleEl) titleEl.textContent = `📊 「${title}」報名與出席核對`;

  await reloadCurrentSignups();
  section?.scrollIntoView({ behavior: "smooth" });
}

async function reloadCurrentSignups() {
  if (!currentViewingFormId) return;
  const tbody = document.getElementById("signupsTableBody");
  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="6" class="text-center">讀取報名資料中...</td></tr>`;

  try {
    const response = await fetch(
      `${GAS_URL}?action=getSignups&formId=${encodeURIComponent(currentViewingFormId)}&t=${Date.now()}`
    );
    const result = await response.json();

    if (result.status === "success") {
      currentSignupsCache = result.signups || [];
      renderSignupsTable();
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center">讀取失敗</td></tr>`;
  }
}

function switchSignupLegion(legion) {
  activeSignupLegion = legion;
  document
    .getElementById("subtabLegionA")
    ?.classList.toggle("active-legion", legion === "LegionA");
  document
    .getElementById("subtabLegionB")
    ?.classList.toggle("active-legion", legion === "LegionB");
  renderSignupsTable();
}

function setOperationMode(mode) {
  operationMode = mode;
  const toggleEl = document.getElementById("operationModeToggle");
  if (toggleEl) toggleEl.checked = mode === "post";

  document
    .getElementById("lblModePre")
    ?.classList.toggle("active-mode", mode === "pre");
  document
    .getElementById("lblModePost")
    ?.classList.toggle("active-mode", mode === "post");

  const thEl = document.getElementById("thOperationCol");
  if (thEl) {
    thEl.textContent =
      mode === "pre"
        ? "戰前操作（是否進分配表）"
        : "戰後操作（實際出席點名）";
  }

  renderSignupsTable();
}

function renderSignupsTable() {
  const tbody = document.getElementById("signupsTableBody");
  if (!tbody) return;

  const listA = currentSignupsCache.filter((s) => s.legion !== "LegionB");
  const listB = currentSignupsCache.filter((s) => s.legion === "LegionB");

  const countAEl = document.getElementById("countLegionA");
  const countBEl = document.getElementById("countLegionB");
  if (countAEl) countAEl.textContent = listA.length;
  if (countBEl) countBEl.textContent = listB.length;

  const targetList = activeSignupLegion === "LegionB" ? listB : listA;

  if (targetList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center">此軍團目前尚無報名資料</td></tr>`;
    return;
  }

  tbody.innerHTML = targetList
    .map((s, idx) => {
      const isRejected = s.preStatus === "rejected";
      const isAbsent = s.postStatus === "absent";

      const rowClasses = [];
      if (isRejected) rowClasses.push("row-rejected");
      if (isAbsent) rowClasses.push("row-absent");

      let badgesHtml = "";
      if (isRejected) {
        badgesHtml += `<span class="badge-absent-alert" style="background:#e5e7eb; border-color:#9ca3af; color:#374151;">🚫 不進分配表</span>`;
      }
      if (isAbsent) {
        badgesHtml += `<span class="badge-absent-alert">❌ 本場沒出席</span>`;
      }
      if (s.hasAbsentHistory) {
        const pastList = (s.absentForms || []).join("、");
        badgesHtml += `<span class="badge-history-warn" title="過往未出席場次：${pastList}">🚨 曾有未出席紀錄</span>`;
      }

      const infoText = s.power
        ? `${s.power} (${s.attendance === "sub" ? "替補" : s.attendance === "partial" ? "遲到/早退" : "正選"})`
        : s.timeSlot || "-";

      let opButtonsHtml = "";
      if (operationMode === "pre") {
        opButtonsHtml = `
          <div class="action-btn-group">
            <button
              type="button"
              class="op-btn ${s.preStatus !== "rejected" ? "selected-approve" : ""}"
              onclick="updateSignupReview(${s.rowIndex}, 'pre', 'approved')"
            >
              ✅ 允許進分配表
            </button>
            <button
              type="button"
              class="op-btn ${s.preStatus === "rejected" ? "selected-reject" : ""}"
              onclick="updateSignupReview(${s.rowIndex}, 'pre', 'rejected')"
            >
              🚫 不進分配表
            </button>
          </div>
        `;
      } else {
        opButtonsHtml = `
          <div class="action-btn-group">
            <button
              type="button"
              class="op-btn ${s.postStatus === "attended" ? "selected-attended" : ""}"
              onclick="updateSignupReview(${s.rowIndex}, 'post', 'attended')"
            >
              ✅ 有出席
            </button>
            <button
              type="button"
              class="op-btn ${s.postStatus === "basic" ? "selected-basic" : ""}"
              onclick="updateSignupReview(${s.rowIndex}, 'post', 'basic')"
            >
              ⚠️ 只有拿基本分
            </button>
            <button
              type="button"
              class="op-btn ${s.postStatus === "absent" ? "selected-absent" : ""}"
              onclick="updateSignupReview(${s.rowIndex}, 'post', 'absent')"
            >
              ❌ 沒出席
            </button>
          </div>
        `;
      }

      return `
        <tr class="${rowClasses.join(" ")}">
          <td>${idx + 1}</td>
          <td><strong>${s.playerName}</strong>${badgesHtml}</td>
          <td><code>${s.playerId || "未填"}</code></td>
          <td>${infoText}</td>
          <td>${s.note || "-"}</td>
          <td>${opButtonsHtml}</td>
        </tr>
      `;
    })
    .join("");
}

async function updateSignupReview(rowIndex, reviewType, value) {
  const target = currentSignupsCache.find((item) => item.rowIndex === rowIndex);
  if (target) {
    if (reviewType === "pre") target.preStatus = value;
    if (reviewType === "post") target.postStatus = value;
    renderSignupsTable();
  }

  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "updateSignupReview",
        rowIndex: rowIndex,
        reviewType: reviewType,
        value: value,
      }),
    });
    const result = await response.json();
    if (result.status !== "success") {
      alert(result.message || "狀態儲存失敗");
      reloadCurrentSignups();
    }
  } catch (err) {
    alert("連線錯誤，請重新整理確認");
  }
}

/* ================= 3. 帳號管理 (僅限 R5) ================= */
async function loadAccountsData() {
  const tbody = document.getElementById("accountsTableBody");
  if (!tbody) return;
  try {
    const response = await fetch(
      `${GAS_URL}?action=getAccounts&t=${Date.now()}`
    );
    const result = await response.json();

    if (result.status === "success") {
      const accounts = result.accounts || [];
      const statAdminsEl = document.getElementById("statTotalAdmins");
      if (statAdminsEl) statAdminsEl.textContent = accounts.length;

      tbody.innerHTML = accounts
        .map(
          (acc) => `
          <tr>
            <td><strong>${acc.account}</strong></td>
            <td>${acc.role}</td>
            <td>
              ${
                acc.role !== "R5"
                  ? `<button type="button" class="btn-danger" onclick="deleteAdminAccount('${acc.account}')">刪除</button>`
                  : `<span style="color:#6b7280;">最高權限</span>`
              }
            </td>
          </tr>
        `
        )
        .join("");
    }
  } catch (err) {
    console.error("帳號讀取失敗", err);
  }
}

async function handleCreateAccount(e) {
  e.preventDefault();
  const account = document.getElementById("newAccUser").value.trim();
  const password = document.getElementById("newAccPass").value.trim();
  const role = document.getElementById("newAccRole").value;

  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "createAccount",
        account: account,
        password: password,
        passkey: password,
        role: role,
        operatorRole: currentUser.role,
      }),
    });
    const result = await response.json();
    if (result.status === "success") {
      alert("帳號建立成功！");
      e.target.reset();
      loadAccountsData();
    } else {
      alert(result.message || "建立失敗");
    }
  } catch (err) {
    alert("連線錯誤");
  }
}

async function deleteAdminAccount(targetAccount) {
  if (!confirm(`確定要刪除帳號「${targetAccount}」嗎？`)) return;
  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "deleteAccount",
        targetAccount: targetAccount,
        operatorRole: currentUser.role,
      }),
    });
    const result = await response.json();
    if (result.status === "success") {
      loadAccountsData();
    }
  } catch (err) {
    alert("刪除失敗");
  }
}
