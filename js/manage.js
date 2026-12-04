const GAS_URL =
  "https://script.google.com/macros/s/AKfycbyFheEVeNFrvuEzv8wdmEyIVbV6gEBteKanIAG9KiTeEBCu6OywvuRVM3i4-9-d-16E/exec";

let currentUser = null;
let historyCache = [];
let usersCache = [];

// 報名表單區塊專用狀態
let signupResponsesCache = [];
let activeSignupLegion = "LegionA"; // "LegionA" 或 "LegionB"
let operationMode = "pre"; // "pre" (戰前審核) 或 "post" (戰後點名)

// 頁面初始化檢查登入狀態
document.addEventListener("DOMContentLoaded", () => {
  const savedUser = sessionStorage.getItem("wos_admin_user");
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    initDashboard();
  }
});

// 登入處理
async function handleLogin() {
  const account = document.getElementById("loginAccount").value.trim();
  const passkey = document.getElementById("loginPasskey").value.trim();
  const errorEl = document.getElementById("loginError");

  if (!account || !passkey) {
    errorEl.textContent = "請輸入帳號與密碼";
    return;
  }

  errorEl.textContent = "驗證中...";

  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({ action: "login", account, passkey }),
    });
    const result = await response.json();

    if (result.status === "success") {
      currentUser = result.user;
      sessionStorage.setItem("wos_admin_user", JSON.stringify(currentUser));
      initDashboard();
    } else {
      errorEl.textContent = result.message || "登入失敗";
    }
  } catch (err) {
    errorEl.textContent = "連線錯誤，請稍後再試";
  }
}

// 登出
function handleLogout() {
  sessionStorage.removeItem("wos_admin_user");
  currentUser = null;
  document.getElementById("mainApp").style.display = "none";
  document.getElementById("loginOverlay").style.display = "flex";
}

// 初始化後台
async function initDashboard() {
  document.getElementById("loginOverlay").style.display = "none";
  document.getElementById("mainApp").style.display = "block";

  document.getElementById("userNameDisplay").textContent =
    currentUser.displayName;
  document.getElementById("userRoleBadge").textContent =
    currentUser.role === "supreme" ? "最高管理員" : "管理員";

  if (currentUser.role !== "supreme") {
    document
      .querySelectorAll(".supreme-only")
      .forEach((el) => (el.style.display = "none"));
  }

  loadDashboardStats();
}

// 快速載入總覽統計
async function loadDashboardStats() {
  const elRecords = document.getElementById("statTotalRecords");
  const elUsers = document.getElementById("statTotalUsers");
  const elStatus = document.getElementById("statSystemStatus");

  elRecords.textContent = "載入中...";
  elUsers.textContent = "載入中...";
  elStatus.textContent = "載入中...";

  try {
    const res = await fetch(`${GAS_URL}?action=getDashboardSummary`);
    const data = await res.json();

    if (data.status === "success") {
      elRecords.textContent = data.totalRecords;
      elUsers.textContent = data.totalUsers;

      const statusMap = {
        active: "正常運行",
        maintenance: "系統維護中",
        offline: "伺服器離線",
      };
      elStatus.textContent = statusMap[data.systemStatus] || "正常運行";

      if (currentUser.role === "supreme") {
        const sel = document.getElementById("configSystemStatus");
        const ann = document.getElementById("configAnnouncement");
        if (sel) sel.value = data.systemStatus;
        if (ann) ann.value = data.announcement;
      }
    }
  } catch (err) {
    elRecords.textContent = "-";
    elUsers.textContent = "-";
    elStatus.textContent = "讀取失敗";
  }
}

// 切換頁籤
function switchTab(tabName, btnEl) {
  document
    .querySelectorAll(".tab-panel")
    .forEach((p) => p.classList.remove("active"));
  document
    .querySelectorAll(".tab-btn")
    .forEach((b) => b.classList.remove("active"));

  if (btnEl) btnEl.classList.add("active");

  if (tabName === "dashboard") {
    document.getElementById("tabDashboard").classList.add("active");
    loadDashboardStats();
  } else if (tabName === "history") {
    document.getElementById("tabHistory").classList.add("active");
    loadHistoryData();
  } else if (tabName === "signup") {
    document.getElementById("tabSignup").classList.add("active");
    loadManageSignupDetails();
  } else if (tabName === "users") {
    document.getElementById("tabUsers").classList.add("active");
    loadUsersData();
  } else if (tabName === "config") {
    document.getElementById("tabConfig").classList.add("active");
  }
}

// 載入歷史紀錄（軍團 1 與軍團 2 各自獨立列顯示，不合併）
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
          let legionKey = item.activeLegion || item.legion || "";

          if (!legionKey && item.legions) {
            if (item.legions.LegionB && !item.legions.LegionA) {
              legionKey = "LegionB";
            } else {
              legionKey = "LegionA";
            }
          }

          const legionBadge =
            legionKey === "LegionB"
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

// 變更紀錄狀態 (軟刪除 / 還原)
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

// ============================================================
// 報名表單管理功能（彈窗建立 + 軍團 1/2 分頁 + 戰前/戰後操作拉桿）
// ============================================================
function openCreateFormModal() {
  document.getElementById("createFormModal").style.display = "flex";
}

function closeCreateFormModal() {
  document.getElementById("createFormModal").style.display = "none";
}

async function createNewSignupForm() {
  const title = document.getElementById("newFormTitle").value.trim();
  const deadline = document.getElementById("newFormDeadline").value;

  if (!title || !deadline) {
    alert("請填寫場次標題與報名截止時間！");
    return;
  }

  try {
    const res = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "createSignupForm",
        title,
        deadline,
        createdBy: currentUser ? currentUser.displayName : "管理員",
      }),
    });
    const data = await res.json();
    alert(data.message || "建立完成！");
    if (data.status === "success") {
      document.getElementById("newFormTitle").value = "";
      document.getElementById("newFormDeadline").value = "";
      closeCreateFormModal();
      loadManageSignupDetails(data.formId);
    }
  } catch (err) {
    alert("建立表單失敗，請檢查網路連線");
  }
}

async function loadManageSignupDetails(selectedId = "") {
  const selectEl = document.getElementById("manageFormSelect");
  const tbody = document.getElementById("manageSignupTableBody");
  const queryId = selectedId || (selectEl ? selectEl.value : "");

  tbody.innerHTML = `<tr><td colspan="7" class="text-center">資料載入中...</td></tr>`;

  try {
    const res = await fetch(
      `${GAS_URL}?action=getSignupData&formId=${encodeURIComponent(queryId)}&t=${Date.now()}`
    );
    const data = await res.json();

    if (selectEl && data.forms) {
      selectEl.innerHTML = "";
      for (let i = data.forms.length - 1; i >= 0; i--) {
        const f = data.forms[i];
        const opt = document.createElement("option");
        opt.value = f.formId;
        opt.innerText = `${f.title} (${f.status === "closed" ? "已截止" : "開放中"})`;
        selectEl.appendChild(opt);
      }
      if (data.activeForm) selectEl.value = data.activeForm.formId;
    }

    if (!data.activeForm) {
      document.getElementById("manageSignupSummary").innerText = "目前尚未建立任何報名表單。";
      tbody.innerHTML = `<tr><td colspan="7" class="text-center">請點擊上方「＋ 新增報名表單」建立場次</td></tr>`;
      return;
    }

    const form = data.activeForm;
    document.getElementById("editFormDeadline").value = form.deadline;

    const deadlineMs = new Date(form.deadline).getTime();
    const isExpired =
      form.status === "closed" || (!isNaN(deadlineMs) && Date.now() > deadlineMs);

    const statusBadge = document.getElementById("manageFormStatusBadge");
    statusBadge.innerText = isExpired ? "狀態：已截止" : "狀態：開放報名中";
    statusBadge.style.color = isExpired ? "#dc2626" : "#03543f";

    signupResponsesCache = data.responses || [];
    const l1Count = signupResponsesCache.filter((r) => r.legion !== "LegionB").length;
    const l2Count = signupResponsesCache.filter((r) => r.legion === "LegionB").length;

    document.getElementById("manageSignupSummary").innerHTML =
      `總報名人數：<strong>${signupResponsesCache.length}</strong> 人（軍團 1：<strong>${l1Count}</strong> 人 ｜ 軍團 2：<strong>${l2Count}</strong> 人）`;

    renderManageSignupTable();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center">讀取失敗</td></tr>`;
  }
}

function switchSignupLegion(legion) {
  activeSignupLegion = legion;
  document
    .getElementById("subtabLegionA")
    .classList.toggle("active-legion", legion === "LegionA");
  document
    .getElementById("subtabLegionB")
    .classList.toggle("active-legion", legion === "LegionB");
  renderManageSignupTable();
}

function toggleOperationMode() {
  const isPost = document.getElementById("operationModeToggle").checked;
  setOperationMode(isPost ? "post" : "pre");
}

function setOperationMode(mode) {
  operationMode = mode;
  document.getElementById("operationModeToggle").checked = mode === "post";

  document
    .getElementById("lblModePre")
    .classList.toggle("active-mode", mode === "pre");
  document
    .getElementById("lblModePost")
    .classList.toggle("active-mode", mode === "post");

  document.getElementById("thOperationCol").textContent =
    mode === "pre"
      ? "戰前操作（是否進分配表）"
      : "戰後操作（出席點名）";

  renderManageSignupTable();
}

function renderManageSignupTable() {
  const tbody = document.getElementById("manageSignupTableBody");

  const listA = signupResponsesCache.filter((r) => r.legion !== "LegionB");
  const listB = signupResponsesCache.filter((r) => r.legion === "LegionB");

  document.getElementById("countLegionA").textContent = listA.length;
  document.getElementById("countLegionB").textContent = listB.length;

  const targetList = activeSignupLegion === "LegionB" ? listB : listA;

  if (targetList.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-center">此軍團目前尚無成員填寫</td></tr>`;
    return;
  }

  const attMap = {
    confirmed: '<span class="status-badge status-active">確定準時</span>',
    full: '<span class="status-badge status-active">確定準時</span>',
    partial: '<span class="status-badge" style="background:#fef3c7; color:#92400e;">遲到 / 早退</span>',
    sub: '<span class="status-badge status-deleted">可排替補</span>',
  };

  tbody.innerHTML = [...targetList]
    .sort((a, b) => (b.power || 0) - (a.power || 0))
    .map((r) => {
      const isRejected = r.preStatus === "rejected";
      const isAbsent = r.postStatus === "absent";

      const rowClasses = [];
      if (isRejected) rowClasses.push("row-rejected");
      if (isAbsent) rowClasses.push("row-absent");

      let badgesHtml = "";
      if (isRejected) {
        badgesHtml += `<span class="badge-absent-alert" style="background:#e5e7eb; border-color:#9ca3af; color:#374151;">🚫 不進分配表</span>`;
      }
      if (isAbsent) {
        badgesHtml += `<span class="badge-absent-alert">❌ 沒出席</span>`;
      }
      if (r.hasAbsentHistory) {
        const pastList = (r.absentForms || []).join("、");
        badgesHtml += `<span class="badge-history-warn" title="過往未出席場次：${pastList}">🚨 曾未出席</span>`;
      }

      let opButtonsHtml = "";
      if (operationMode === "pre") {
        opButtonsHtml = `
          <div class="action-btn-group">
            <button
              type="button"
              class="op-btn ${r.preStatus !== "rejected" ? "selected-approve" : ""}"
              onclick="updateSignupReview(${r.rowIndex}, 'pre', 'approved')"
            >
              ✅ 進分配表
            </button>
            <button
              type="button"
              class="op-btn ${r.preStatus === "rejected" ? "selected-reject" : ""}"
              onclick="updateSignupReview(${r.rowIndex}, 'pre', 'rejected')"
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
              class="op-btn ${r.postStatus === "attended" ? "selected-attended" : ""}"
              onclick="updateSignupReview(${r.rowIndex}, 'post', 'attended')"
            >
              ✅ 有出席
            </button>
            <button
              type="button"
              class="op-btn ${r.postStatus === "basic" ? "selected-basic" : ""}"
              onclick="updateSignupReview(${r.rowIndex}, 'post', 'basic')"
            >
              ⚠️ 只有拿基本分
            </button>
            <button
              type="button"
              class="op-btn ${r.postStatus === "absent" ? "selected-absent" : ""}"
              onclick="updateSignupReview(${r.rowIndex}, 'post', 'absent')"
            >
              ❌ 沒出席
            </button>
          </div>
        `;
      }

      return `
        <tr class="${rowClasses.join(" ")}">
          <td><strong>${r.playerName}</strong>${badgesHtml}</td>
          <td><code>${r.playerId || "-"}</code></td>
          <td><strong>${(r.power || 0).toLocaleString()}</strong></td>
          <td>${attMap[r.attendance] || r.attendance || "-"}</td>
          <td>${r.voice === "yes" ? "🎙️ 可以" : "🔇 無法語音"}</td>
          <td>${r.note || "-"}</td>
          <td>${opButtonsHtml}</td>
        </tr>
      `;
    })
    .join("");
}

async function updateSignupReview(rowIndex, reviewType, value) {
  const target = signupResponsesCache.find((item) => item.rowIndex === rowIndex);
  if (target) {
    if (reviewType === "pre") target.preStatus = value;
    if (reviewType === "post") target.postStatus = value;
    renderManageSignupTable();
  }

  try {
    const res = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "updateSignupReview",
        rowIndex,
        reviewType,
        value,
      }),
    });
    const data = await res.json();
    if (data.status !== "success") {
      alert(data.message || "狀態儲存失敗");
      loadManageSignupDetails();
    }
  } catch (err) {
    alert("連線錯誤，請重新整理確認");
  }
}

async function updateFormDeadline(statusOverride) {
  const formId = document.getElementById("manageFormSelect").value;
  const deadline = document.getElementById("editFormDeadline").value;

  if (!formId) {
    alert("請先選擇表單！");
    return;
  }
  if (statusOverride === "active" && !deadline) {
    alert("請設定有效的截止日期與時間！");
    return;
  }

  try {
    const res = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "updateSignupDeadline",
        formId,
        deadline,
        status: statusOverride,
      }),
    });
    const data = await res.json();
    alert(data.message || "已更新！");
    loadManageSignupDetails(formId);
  } catch (err) {
    alert("更新失敗，請稍後再試");
  }
}

function copySignupLink() {
  const formId = document.getElementById("manageFormSelect").value;
  const url = `https://jeremytseng12.github.io/2647WOSFOUNDRY/signup${
    formId ? `?formId=${formId}` : ""
  }`;
  navigator.clipboard.writeText(url);
  alert("報名表單連結已複製到剪貼簿：\n" + url);
}

// ============================================================
// 載入使用者名冊
// ============================================================
async function loadUsersData() {
  const tbody = document.getElementById("usersTableBody");
  try {
    const response = await fetch(
      `${GAS_URL}?action=getUsers&role=${currentUser.role}`
    );
    const result = await response.json();

    if (result.status === "success") {
      usersCache = result.users || [];
      document.getElementById("statTotalUsers").textContent = usersCache.length;

      tbody.innerHTML = usersCache
        .map(
          (u) => `
            <tr>
              <td>${u.rowIndex}</td>
              <td>${u.account}</td>
              <td>${u.passkey}</td>
              <td>${u.displayName}</td>
              <td>${u.role === "supreme" ? "最高管理員" : "管理員"}</td>
              <td><span class="status-badge ${u.status === "disabled" ? "status-deleted" : "status-active"}">${u.status === "disabled" ? "停用" : "啟用"}</span></td>
              <td>${new Date(u.createdAt).toLocaleDateString()}</td>
              <td>
                ${u.account !== currentUser.account ? `<button class="btn-danger" onclick="deleteUser(${u.rowIndex})">刪除</button>` : "-"}
              </td>
            </tr>
          `
        )
        .join("");
    }
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center">讀取失敗</td></tr>`;
  }
}

// 新增使用者互動
function openUserModal() {
  document.getElementById("userModal").style.display = "flex";
}
function closeUserModal() {
  document.getElementById("userModal").style.display = "none";
}

async function submitNewUser() {
  const account = document.getElementById("newAccount").value.trim();
  const passkey = document.getElementById("newPasskey").value.trim();
  const displayName = document.getElementById("newDisplayName").value.trim();
  const role = document.getElementById("newRole").value;

  if (!account || !passkey || !displayName) {
    alert("所有欄位皆為必填");
    return;
  }

  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "addUser",
        operatorRole: currentUser.role,
        account,
        passkey,
        displayName,
        role,
      }),
    });
    const result = await response.json();
    if (result.status === "success") {
      closeUserModal();
      loadUsersData();
    } else {
      alert(result.message);
    }
  } catch (err) {
    alert("連線錯誤");
  }
}

async function deleteUser(rowIndex) {
  if (!confirm("確定要刪除此帳號嗎？")) return;
  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "deleteUser",
        operatorRole: currentUser.role,
        rowIndex: rowIndex,
      }),
    });
    const result = await response.json();
    if (result.status === "success") {
      loadUsersData();
    } else {
      alert(result.message);
    }
  } catch (err) {
    alert("連線錯誤");
  }
}

// 載入與儲存系統設定
async function loadSystemConfig() {
  try {
    const response = await fetch(`${GAS_URL}?action=getSystemConfig`);
    const result = await response.json();
    if (result.status === "success" || result.systemStatus) {
      document.getElementById("configSystemStatus").value =
        result.systemStatus || "active";
      document.getElementById("configAnnouncement").value =
        result.announcement || "";

      const statusMap = {
        active: "正常運行",
        maintenance: "系統維護中",
        offline: "伺服器離線",
      };
      document.getElementById("statSystemStatus").textContent =
        statusMap[result.systemStatus] || "正常運行";
    }
  } catch (err) {}
}

async function saveSystemConfig() {
  const systemStatus = document.getElementById("configSystemStatus").value;
  const announcement = document.getElementById("configAnnouncement").value;

  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "setSystemConfig",
        operatorRole: currentUser.role,
        systemStatus,
        announcement,
      }),
    });
    const result = await response.json();
    if (result.status === "success") {
      alert("系統設定已儲存");
      loadSystemConfig();
    } else {
      alert(result.message);
    }
  } catch (err) {
    alert("連線錯誤");
  }
}
