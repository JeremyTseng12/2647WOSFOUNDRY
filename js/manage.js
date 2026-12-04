/* ============================================================
   2647 WOS FOUNDRY v3.0 - 管理員後台控制邏輯 (manage.js)
   ============================================================ */

const GAS_URL =
  "https://script.google.com/macros/s/AKfycbx-4xvziaIiJArAbvVuMaMx4s5ZQ-JETLAu-rSC1j-9n-FS6fDJjvh4HbqjzPwrc4hY/exec";

let currentUser = null;
let historyCache = [];
let formsCache = [];

// 報名名單與點名審核狀態
let currentViewingFormId = "";
let currentViewingFormTitle = "";
let currentSignupsCache = [];
let activeSignupLegion = "LegionA"; // "LegionA" 或 "LegionB"
let operationMode = "pre"; // "pre" (戰前審核) 或 "post" (戰後出席)

// 頁面初始化：檢查 Session
window.addEventListener("DOMContentLoaded", () => {
  const savedUser = sessionStorage.getItem("wos_admin_user");
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    initDashboard();
  }
});

// 處理管理員登入
async function handleAdminLogin(e) {
  e.preventDefault();
  const account = document.getElementById("loginAccount").value.trim();
  const password = document.getElementById("loginPassword").value.trim();
  const btn = e.target.querySelector("button[type='submit']");

  btn.disabled = true;
  btn.textContent = "驗證中...";

  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "login",
        account: account,
        password: password,
      }),
    });
    const result = await response.json();

    if (result.status === "success") {
      currentUser = {
        account: result.account,
        role: result.role,
      };
      sessionStorage.setItem("wos_admin_user", JSON.stringify(currentUser));
      initDashboard();
    } else {
      alert(result.message || "登入失敗");
    }
  } catch (err) {
    alert("連線失敗，請檢查 GAS 部署狀態");
  } finally {
    btn.disabled = false;
    btn.textContent = "登入系統";
  }
}

// 登出系統
function handleLogout() {
  sessionStorage.removeItem("wos_admin_user");
  location.reload();
}

// 初始化儀表板
function initDashboard() {
  document.getElementById("loginOverlay").style.display = "none";
  document.getElementById("adminContainer").style.display = "block";
  document.getElementById("currentUserBadge").textContent =
    `${currentUser.account} (${currentUser.role})`;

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

// 分頁切換
function switchTab(tabId, btnEl) {
  document.querySelectorAll(".tab-content").forEach((el) => el.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach((el) => el.classList.remove("active"));
  document.getElementById(tabId).classList.add("active");
  btnEl.classList.add("active");
}

/* ================= 1. 歷史分配紀錄管理 ================= */
async function loadHistoryData() {
  const tbody = document.getElementById("historyTableBody");
  tbody.innerHTML = `<tr><td colspan="7" class="text-center">資料載入中...</td></tr>`;

  try {
    const response = await fetch(
      `${GAS_URL}?action=getHistory&includeDeleted=true&t=${Date.now()}`
    );
    const result = await response.json();

    if (result.status === "success" || result.history) {
      historyCache = result.history || [];
      document.getElementById("statTotalRecords").textContent =
        historyCache.filter((h) => h.status !== "deleted").length;

      if (historyCache.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center">目前無任何紀錄</td></tr>`;
        return;
      }

      const sortedRows = [...historyCache].sort((a, b) => b.rowIndex - a.rowIndex);

      tbody.innerHTML = sortedRows
        .map((item) => {
          const legionBadge =
            item.activeLegion === "LegionB"
              ? '<span class="status-badge" style="background:rgba(255,85,0,0.15); border:1px solid #ff5500; color:#ff5500;">⚔️ 軍團 2</span>'
              : '<span class="status-badge" style="background:rgba(0,170,255,0.15); border:1px solid #00aaff; color:#00aaff;">🛡️ 軍團 1</span>';

          return `
            <tr>
              <td>${item.rowIndex}</td>
              <td>${item.updateTime || "-"}</td>
              <td>${item.title || "無標題"}</td>
              <td>${legionBadge}</td>
              <td>${item.author || "指揮官"}</td>
              <td>
                <span class="status-badge ${item.status === "deleted" ? "status-deleted" : "status-active"}">
                  ${item.status === "deleted" ? "停用" : "正常"}
                </span>
              </td>
              <td>
                ${
                  item.status === "deleted"
                    ? `<button class="btn-secondary" onclick="changeRecordStatus(${item.rowIndex}, 'restoreRecord')">還原</button>`
                    : `<button class="btn-danger" onclick="changeRecordStatus(${item.rowIndex}, 'deleteRecord')">停用</button>`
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
function openCreateFormModal() {
  document.getElementById("createFormModal").classList.add("show");
}

function closeCreateFormModal() {
  document.getElementById("createFormModal").classList.remove("show");
}

async function handleCreateForm(e) {
  e.preventDefault();
  const title = document.getElementById("newFormTitle").value.trim();
  const rawDeadline = document.getElementById("newFormDeadline").value;
  // 轉成標準 ISO 字串確保跨時區正確解析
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
      document.getElementById("newFormTitle").value = "";
      document.getElementById("newFormDeadline").value = "";
      closeCreateFormModal();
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
  tbody.innerHTML = `<tr><td colspan="5" class="text-center">表單載入中...</td></tr>`;

  try {
    const response = await fetch(
      `${GAS_URL}?action=getSignupForms&t=${Date.now()}`
    );
    const result = await response.json();

    if (result.status === "success") {
      formsCache = result.forms || [];
      document.getElementById("statOpenForms").textContent =
        formsCache.filter((f) => f.status === "open").length;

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
          const shareUrl = `${baseUrl}/signup.html?formId=${f.formId}`;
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
                  <button class="btn-primary" onclick="copyShareLink('${shareUrl}')">複製連結</button>
                  <button class="btn-secondary" onclick="viewSignups('${f.formId}', '${f.title.replace(/'/g, "\\'")}')">檢視與點名</button>
                  ${
                    f.status === "open"
                      ? `<button class="btn-danger" onclick="toggleFormStatus('${f.formId}', 'closed')">關閉</button>`
                      : `<button class="btn-secondary" onclick="toggleFormStatus('${f.formId}', 'open')">重開</button>`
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

// 檢視單一表單報名明細與點名審核
async function viewSignups(formId, title) {
  currentViewingFormId = formId;
  currentViewingFormTitle = title;

  const card = document.getElementById("signupDetailCard");
  card.style.display = "block";
  document.getElementById("signupDetailTitle").textContent =
    `📊 「${title}」報名與出席管理`;

  await reloadCurrentSignups();
  card.scrollIntoView({ behavior: "smooth" });
}

async function reloadCurrentSignups() {
  if (!currentViewingFormId) return;
  const tbody = document.getElementById("signupsTableBody");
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

// 切換軍團 1 / 軍團 2 子分頁
function switchSignupLegion(legion) {
  activeSignupLegion = legion;
  document
    .getElementById("subtabLegionA")
    .classList.toggle("active-a", legion === "LegionA");
  document
    .getElementById("subtabLegionB")
    .classList.toggle("active-b", legion === "LegionB");
  renderSignupsTable();
}

// 切換戰前操作 / 戰後操作拉桿
function toggleOperationMode() {
  const isPost = document.getElementById("operationModeToggle").checked;
  setOperationMode(isPost ? "post" : "pre");
}

function setOperationMode(mode) {
  operationMode = mode;
  const toggle = document.getElementById("operationModeToggle");
  toggle.checked = mode === "post";

  document
    .getElementById("lblModePre")
    .classList.toggle("active-pre", mode === "pre");
  document
    .getElementById("lblModePost")
    .classList.toggle("active-post", mode === "post");

  document.getElementById("thOperationCol").textContent =
    mode === "pre"
      ? "戰前操作（是否進分配表）"
      : "戰後操作（實際出席點名）";

  renderSignupsTable();
}

// 渲染目前軍團子分頁與對應模式的操作表格
function renderSignupsTable() {
  const tbody = document.getElementById("signupsTableBody");

  const listA = currentSignupsCache.filter((s) => s.legion !== "LegionB");
  const listB = currentSignupsCache.filter((s) => s.legion === "LegionB");

  document.getElementById("countLegionA").textContent = listA.length;
  document.getElementById("countLegionB").textContent = listB.length;

  const targetList = activeSignupLegion === "LegionB" ? listB : listA;

  if (targetList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center">此軍團目前尚無報名資料</td></tr>`;
    return;
  }

  tbody.innerHTML = targetList
    .map((s, idx) => {
      const isRejected = s.preStatus === "rejected";
      const isAbsent = s.postStatus === "absent";

      // 整列樣式標記（戰前剔除變暗；戰後沒出席紅底高亮）
      let rowClasses = [];
      if (isRejected) rowClasses.push("row-rejected");
      if (isAbsent) rowClasses.push("row-absent");

      // 狀態徽章
      let badgesHtml = "";
      if (isRejected) {
        badgesHtml += `<span class="badge-absent-alert" style="border-color:#94a3b8; color:#cbd5e1; background:rgba(148,163,184,0.2);">🚫 不進分配表</span>`;
      }
      if (isAbsent) {
        badgesHtml += `<span class="badge-absent-alert">❌ 本場沒出席</span>`;
      }
      if (s.hasAbsentHistory) {
        const pastList = (s.absentForms || []).join("、");
        badgesHtml += `<span class="badge-history-warn" title="過往未出席場次：${pastList}">🚨 曾有未出席紀錄</span>`;
      }

      // 根據拉桿模式決定右側操作欄位按鈕（皆為獨立按鈕，不合併）
      let opButtonsHtml = "";
      if (operationMode === "pre") {
        opButtonsHtml = `
          <div class="action-btn-group">
            <button
              class="op-btn ${s.preStatus !== "rejected" ? "selected-approve" : ""}"
              onclick="updateSignupReview(${s.rowIndex}, 'pre', 'approved')"
            >
              ✅ 允許進分配表
            </button>
            <button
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
              class="op-btn ${s.postStatus === "attended" ? "selected-attended" : ""}"
              onclick="updateSignupReview(${s.rowIndex}, 'post', 'attended')"
            >
              ✅ 有出席
            </button>
            <button
              class="op-btn ${s.postStatus === "basic" ? "selected-basic" : ""}"
              onclick="updateSignupReview(${s.rowIndex}, 'post', 'basic')"
            >
              ⚠️ 只有拿基本分
            </button>
            <button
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
          <td>${s.timeSlot}</td>
          <td>${s.note || "-"}</td>
          <td>${opButtonsHtml}</td>
        </tr>
      `;
    })
    .join("");
}

// 即時更新戰前審核或戰後出席狀態
async function updateSignupReview(rowIndex, reviewType, value) {
  // 先在本地快取樂觀更新畫面，操作零延遲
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
  try {
    const response = await fetch(
      `${GAS_URL}?action=getAccounts&t=${Date.now()}`
    );
    const result = await response.json();

    if (result.status === "success") {
      const accounts = result.accounts || [];
      document.getElementById("statTotalAdmins").textContent = accounts.length;

      tbody.innerHTML = accounts
        .map(
          (acc) => `
          <tr>
            <td><strong>${acc.account}</strong></td>
            <td>${acc.role}</td>
            <td>
              ${
                acc.role !== "R5"
                  ? `<button class="btn-danger" onclick="deleteAdminAccount('${acc.account}')">刪除</button>`
                  : `<span style="color:#64748b;">最高權限</span>`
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
