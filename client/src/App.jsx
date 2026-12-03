import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

const TIER_ORDER = ["A Listers", "mega", "macro", "micro", "nano"];
const SESSION_STORAGE_KEY = "vexlytic_session_v1";

const EXECUTION_STATUS_OPTIONS = [
  "Draft",
  "Brief Shared",
  "In Progress",
  "Posted / Live",
  "Completed",
];

const PAYMENT_STATUS_OPTIONS = ["Unpaid", "Invoice Raised", "Paid"];
const INVOICE_STATUS_OPTIONS = ["Draft", "Sent", "Paid", "Overdue"];

const DEFAULT_BILL_TO_TEXT =
  "Customer Name : \nContact Person : \nGSTIN / Tax ID : \nBilling Address : ";

function normalizeSearchToken(rawQuery) {
  const trimmed = String(rawQuery || "").trim().toLowerCase();
  if (!trimmed) return "";
  const withoutQuery = trimmed.split("?")[0];

  const igMatch = withoutQuery.match(/instagram\.com\/(?:_u\/)?([^/?#]+)/i);
  if (igMatch) {
    return igMatch[1].replace(/^@/, "").trim().toLowerCase();
  }

  const ytMatch = withoutQuery.match(
    /youtube\.com\/(?:@|c\/|channel\/|user\/)?([^/?#]+)/i
  );
  if (ytMatch) {
    return ytMatch[1].replace(/^@/, "").trim().toLowerCase();
  }

  return trimmed.replace(/^@/, "").trim();
}

function resolveCreatorHref(creatorUrl, creatorName) {
  const rawUrl = String(creatorUrl || "").trim();
  if (rawUrl) {
    if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
    if (rawUrl.startsWith("@")) {
      return `https://www.instagram.com/${rawUrl.slice(1).trim()}/`;
    }
    return `https://${rawUrl}`;
  }
  const rawName = String(creatorName || "").trim();
  if (rawName.startsWith("@")) {
    return `https://www.instagram.com/${rawName.slice(1).trim()}/`;
  }
  return "";
}

function createBlankInvoiceForm() {
  const today = new Date().toISOString().slice(0, 10);
  const randSuffix = String(Math.floor(1000 + Math.random() * 9000));
  return {
    _id: null,
    invoiceNumber: `INV-${today.replace(/-/g, "")}-${randSuffix}`,
    invoiceDate: today,
    dueDate: "",
    status: "Draft",
    fromCompany: "Echove Media",
    fromDetails:
      "Address : 11/7 Raksha manak bhawan , Mathura Road, Harayana 121003",
    billToDetails: DEFAULT_BILL_TO_TEXT,
    billToName: "",
    billToCompany: "",
    billToAddress: "",
    billToTaxId: "",
    campaignRef: "",
    items: [
      {
        _rowId: `row-${Date.now()}-1`,
        description: "",
        creatorName: "",
        creatorUrl: "",
        qty: 1,
        rate: 0,
        amount: 0,
      },
    ],
    reimbursementLabel: "Creator / Production Reimbursement",
    reimbursementAmount: 0,
    taxLabel: "IGST",
    taxRate: 18,
    currencySymbol: "₹",
    bankDetails:
      "Beneficiary Name : ECHOVE MEDIA\nBank Name: PUNJAB NATIONAL BANK\nA/C NO: 2258002100027841\nIFSC code : PUNB0225800\nGSTIN: 06BTCPJ8351D1ZW\nPAN : BTCPJ8351D",
    signatoryName: "Authorised signatory",
    terms:
      "1. Payment should be cleared within the above mentioned due date.\n2. TDS, if applicable, may be deducted at the rate of 1% under the provisions of section 194C of the Income Tax Act,1961, on the Taxable Value excluding the Goods and Service Tax component of the Tax Invoice.\n3. We reserve the right to change our terms & conditions without notice.\n4. Please pay within 7 days from the date of invoice, overdue interest @ 14% will be charged on delayed payment.",
  };
}

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed?.token ||
      !parsed?.expiresAt ||
      Date.now() >= Number(parsed.expiresAt)
    ) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function roundFollowersClean(num) {
  const count = Math.max(0, Math.floor(Number(num) || 0));
  if (count < 1_000) return count;
  if (count < 100_000) return Math.floor(count / 1_000) * 1_000;
  return Math.floor(count / 10_000) * 10_000;
}

function formatCompactFollowers(num) {
  const rounded = roundFollowersClean(num);
  if (rounded >= 1_000_000) {
    return `${(rounded / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`;
  }
  if (rounded >= 1_000) {
    return `${(rounded / 1_000).toFixed(1).replace(/\.?0+$/, "")}K`;
  }
  return String(rounded);
}

function formatContactDisplay(creator) {
  const parts = [];
  if (creator?.email) parts.push(creator.email);
  if (creator?.phone) parts.push(creator.phone);
  return parts.join(" | ");
}

function arraysEqual(a = [], b = []) {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((val, idx) => val === sortedB[idx]);
}

function MultiSelectDropdown({
  label,
  placeholder,
  options,
  selected,
  onChange,
  allowCreate = false,
  onCreateOption,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    function handleOutsideClick(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, query]);

  const exactExists = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.some((opt) => opt.toLowerCase() === q);
  }, [options, query]);

  function toggleItem(item) {
    if (selected.includes(item)) {
      onChange(selected.filter((x) => x !== item));
    } else {
      onChange([...selected, item]);
    }
  }

  async function handleAddNew() {
    const trimmed = query.trim();
    if (!trimmed || !onCreateOption) return;
    setCreating(true);
    try {
      await onCreateOption(trimmed);
      if (!selected.includes(trimmed)) {
        onChange([...selected, trimmed]);
      }
      setQuery("");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="vx-ms" ref={containerRef}>
      <label className="vx-label">{label}</label>
      <button
        type="button"
        className={`vx-ms-trigger ${open ? "is-open" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <div className="vx-ms-pills">
          {selected.length === 0 ? (
            <span className="vx-ms-placeholder">{placeholder}</span>
          ) : (
            selected.map((item) => (
              <span
                key={item}
                className="vx-ms-pill"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleItem(item);
                }}
              >
                {item} <span className="vx-ms-x">×</span>
              </span>
            ))
          )}
        </div>
        <span className="vx-ms-caret">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="vx-ms-menu">
          <div className="vx-ms-search-row">
            <input
              type="text"
              className="vx-ms-search"
              placeholder={`Filter ${label.toLowerCase()}...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            {selected.length > 0 && (
              <button
                type="button"
                className="vx-ms-clear"
                onClick={() => onChange([])}
              >
                Clear
              </button>
            )}
          </div>

          {allowCreate && query.trim() && !exactExists && (
            <button
              type="button"
              className="vx-ms-create"
              disabled={creating}
              onClick={handleAddNew}
            >
              {creating ? "Adding..." : `+ Add "${query.trim()}"`}
            </button>
          )}

          <div className="vx-ms-list">
            {filteredOptions.length === 0 ? (
              <div className="vx-ms-empty">No matches</div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selected.includes(opt);
                return (
                  <label
                    key={opt}
                    className={`vx-ms-opt ${checked ? "is-checked" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem(opt)}
                    />
                    <span>{opt}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(() => loadStoredSession());
  const [authMode, setAuthMode] = useState("login");
  const [authUsername, setAuthUsername] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");

  const [activePage, setActivePage] = useState("home");

  const isAdmin = session?.user?.role === "admin";

  // Redirect non-admin members back to Home if they attempt to access an admin-only page
  useEffect(() => {
    if (!session?.token) return;
    const adminOnlyPages = ["categories", "execution", "invoices", "approvals"];
    if (!isAdmin && adminOnlyPages.includes(activePage)) {
      setActivePage("home");
    }
  }, [session?.token, isAdmin, activePage]);

  // Admin approvals state
  const [usersList, setUsersList] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [categoryOptions, setCategoryOptions] = useState([]);
  const [languageOptions, setLanguageOptions] = useState([]);
  const [regionOptions, setRegionOptions] = useState([]);
  const [tierOptions, setTierOptions] = useState(TIER_ORDER);

  const [newCategoryName, setNewCategoryName] = useState("");
  const [categoryTableFilter, setCategoryTableFilter] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);

  // Creators add form state
  const [url, setUrl] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedLanguages, setSelectedLanguages] = useState([]);
  const [selectedTiers, setSelectedTiers] = useState([]);
  const [selectedRegions, setSelectedRegions] = useState([]);
  const [forceRefresh, setForceRefresh] = useState(false);
  const [submittingCreator, setSubmittingCreator] = useState(false);
  const [refreshingStale, setRefreshingStale] = useState(false);
  const [creatorsPageSearch, setCreatorsPageSearch] = useState("");

  const [creators, setCreators] = useState([]);
  const [loadingCreators, setLoadingCreators] = useState(false);
  const [selectedCreatorIds, setSelectedCreatorIds] = useState([]);
  const [filterSearch, setFilterSearch] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterLanguage, setFilterLanguage] = useState("all");
  const [filterTier, setFilterTier] = useState("all");
  const [filterRegion, setFilterRegion] = useState("all");
  const [groupBy, setGroupBy] = useState("none");

  const [includeCategoryCol, setIncludeCategoryCol] = useState(true);
  const [includeLanguageCol, setIncludeLanguageCol] = useState(true);
  const [includeRegionCol, setIncludeRegionCol] = useState(true);
  const [includeContactCol, setIncludeContactCol] = useState(false);

  // Campaign & Execution state
  const [executions, setExecutions] = useState([]);
  const [loadingExecutions, setLoadingExecutions] = useState(false);
  const [execSearch, setExecSearch] = useState("");
  const [execPocFilter, setExecPocFilter] = useState("");
  const [execProductFilter, setExecProductFilter] = useState("");
  const [execDateFilter, setExecDateFilter] = useState("");
  const [execMonthFilter, setExecMonthFilter] = useState("");
  const [execStatusFilter, setExecStatusFilter] = useState("all");
  const [execPaymentFilter, setExecPaymentFilter] = useState("all");

  const [execCampaign, setExecCampaign] = useState("");
  const [execBrand, setExecBrand] = useState("");
  const [execPoc, setExecPoc] = useState("");
  const [execProduct, setExecProduct] = useState("");
  const [execDate, setExecDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [execDraftCreators, setExecDraftCreators] = useState([]);

  const [execCreatorSource, setExecCreatorSource] = useState("db");
  const [execSelectedCreatorId, setExecSelectedCreatorId] = useState("");
  const [execCreatorName, setExecCreatorName] = useState("");
  const [execCreatorHandle, setExecCreatorHandle] = useState("");
  const [execCreatorLink, setExecCreatorLink] = useState("");
  const [execDeliverable, setExecDeliverable] = useState("1 Reel");
  const [execContentLink, setExecContentLink] = useState("");
  const [execAmount, setExecAmount] = useState("");
  const [execStatus, setExecStatus] = useState("In Progress");
  const [execPayment, setExecPayment] = useState("Unpaid");
  const [appendTargetExecutionId, setAppendTargetExecutionId] = useState("");
  const [submittingExecution, setSubmittingExecution] = useState(false);

  // Interactive Invoice Canvas state
  const [invoices, setInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState(() => createBlankInvoiceForm());
  const [savingInvoice, setSavingInvoice] = useState(false);

  // In-app confirmation modal state (replaces window.confirm)
  const [confirmModal, setConfirmModal] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [banner, setBanner] = useState(null);
  const [editingCreator, setEditingCreator] = useState(null);
  const [editUsername, setEditUsername] = useState("");
  const [editProfileUrl, setEditProfileUrl] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editCategories, setEditCategories] = useState([]);
  const [editLanguages, setEditLanguages] = useState([]);
  const [editTiers, setEditTiers] = useState([]);
  const [editRegions, setEditRegions] = useState([]);
  const [savingEdit, setSavingEdit] = useState(false);

  async function executeConfirmedAction() {
    if (!confirmModal?.onConfirm) return;
    setConfirmBusy(true);
    try {
      await confirmModal.onConfirm();
      setConfirmModal(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  const handleSignOut = useCallback(
    async (sessionExpired = false) => {
      const token = session?.token;
      localStorage.removeItem(SESSION_STORAGE_KEY);
      setSession(null);
      setCreators([]);
      setExecutions([]);
      setInvoices([]);
      setUsersList([]);
      setSelectedCreatorIds([]);
      setActivePage("home");
      if (token) {
        try {
          await fetch("/api/auth/logout", {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          });
        } catch {
          // Ignore logout network error
        }
      }
      if (sessionExpired) {
        setAuthError("Session expired. Sign in again.");
      }
    },
    [session?.token]
  );

  useEffect(() => {
    if (!session?.expiresAt) return;
    const timer = setInterval(() => {
      if (Date.now() >= Number(session.expiresAt)) {
        handleSignOut(true);
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [session, handleSignOut]);

  const authFetch = useCallback(
    async (endpoint, options = {}) => {
      const headers = {
        ...(options.headers || {}),
        ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
      };
      const res = await fetch(endpoint, { ...options, headers });
      if (res.status === 401) {
        await handleSignOut(true);
      }
      return res;
    },
    [session?.token, handleSignOut]
  );

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError("");
    setAuthNotice("");
    setAuthSubmitting(true);

    try {
      const endpoint =
        authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        authMode === "register"
          ? {
              username: authUsername.trim(),
              password: authPassword,
              email: authEmail.trim() || null,
            }
          : {
              username: authUsername.trim(),
              password: authPassword,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Unable to authenticate.");
        return;
      }

      if (data.pending) {
        setAuthNotice(
          data.message ||
            "Account request sent to admin. You will be notified once approved."
        );
        setAuthPassword("");
        setAuthEmail("");
        setAuthMode("login");
        return;
      }

      const nextSession = {
        token: data.token,
        expiresAt: data.expiresAt,
        user: data.user,
      };
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
      setSession(nextSession);
      setAuthPassword("");
      setAuthEmail("");
      setActivePage("home");
      setBanner(null);
    } catch (err) {
      setAuthError(err.message || "Network error.");
    } finally {
      setAuthSubmitting(false);
    }
  }

  const fetchUsersList = useCallback(async () => {
    if (!session?.token || !isAdmin) return;
    setLoadingUsers(true);
    try {
      const res = await authFetch("/api/auth/users");
      if (!res.ok) return;
      const data = await res.json();
      setUsersList(data.users || []);
    } catch (err) {
      console.error("Failed to fetch users:", err);
    } finally {
      setLoadingUsers(false);
    }
  }, [session?.token, isAdmin, authFetch]);

  useEffect(() => {
    if (activePage === "approvals" && isAdmin) {
      fetchUsersList();
    }
  }, [activePage, isAdmin, fetchUsersList]);

  async function handleUpdateUserStatus(userId, status) {
    if (!isAdmin) return;
    setBanner(null);
    try {
      const res = await authFetch(`/api/auth/users/${userId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to update user status.",
        });
        return;
      }
      setUsersList((prev) =>
        prev.map((u) => (u._id === data.user._id ? data.user : u))
      );
      setBanner({
        type: "success",
        text: `@${data.user.username} marked as ${status}.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err.message || "Error updating user status.",
      });
    }
  }

  useEffect(() => {
    if (!session?.token) return;
    async function loadOptions() {
      try {
        const res = await authFetch("/api/creators/options");
        if (!res.ok) return;
        const data = await res.json();
        setCategoryOptions(data.categories || []);
        setLanguageOptions(data.languages || []);
        setRegionOptions(data.regions || []);
        if (Array.isArray(data.tiers) && data.tiers.length > 0) {
          setTierOptions(data.tiers);
        }
      } catch (err) {
        console.error("Failed to load options:", err);
      }
    }
    loadOptions();
  }, [session?.token, authFetch]);

  const fetchCreatorsList = useCallback(
    async (signal) => {
      if (!session?.token) return;
      setLoadingCreators(true);
      try {
        const params = new URLSearchParams();
        if (activePage === "search") {
          if (filterCategory !== "all") params.set("category", filterCategory);
          if (filterLanguage !== "all") params.set("language", filterLanguage);
          if (filterTier !== "all") params.set("tier", filterTier);
          if (filterRegion !== "all") params.set("region", filterRegion);
          if (filterSearch.trim()) params.set("search", filterSearch.trim());
        }

        const res = await authFetch(`/api/creators?${params.toString()}`, {
          signal,
        });
        if (!res.ok) return;
        const data = await res.json();
        const list = data.creators || [];
        setCreators(list);
        const visibleSet = new Set(list.map((c) => c._id));
        setSelectedCreatorIds((prev) => prev.filter((id) => visibleSet.has(id)));
      } catch (err) {
        if (err.name !== "AbortError") {
          console.error("Failed to fetch creators:", err);
        }
      } finally {
        setLoadingCreators(false);
      }
    },
    [
      session?.token,
      authFetch,
      activePage,
      filterCategory,
      filterLanguage,
      filterTier,
      filterRegion,
      filterSearch,
    ]
  );

  useEffect(() => {
    if (!session?.token) return;
    const allowedPages = isAdmin
      ? ["creators", "search", "execution", "invoices"]
      : ["creators", "search"];
    if (!allowedPages.includes(activePage)) {
      return;
    }
    const controller = new AbortController();
    fetchCreatorsList(controller.signal);
    return () => controller.abort();
  }, [session?.token, isAdmin, activePage, fetchCreatorsList]);

  const fetchExecutionsList = useCallback(async () => {
    if (!session?.token || !isAdmin) return;
    setLoadingExecutions(true);
    try {
      const params = new URLSearchParams();
      if (execStatusFilter !== "all") params.set("status", execStatusFilter);
      if (execPaymentFilter !== "all") {
        params.set("paymentStatus", execPaymentFilter);
      }
      if (execPocFilter.trim()) params.set("poc", execPocFilter.trim());
      if (execProductFilter.trim()) {
        params.set("product", execProductFilter.trim());
      }
      if (execDateFilter) params.set("date", execDateFilter);
      if (execMonthFilter) params.set("month", execMonthFilter);
      if (execSearch.trim()) params.set("search", execSearch.trim());

      const res = await authFetch(`/api/executions?${params.toString()}`);
      if (!res.ok) return;
      const data = await res.json();
      setExecutions(data.executions || []);
    } catch (err) {
      console.error("Failed to fetch executions:", err);
    } finally {
      setLoadingExecutions(false);
    }
  }, [
    session?.token,
    isAdmin,
    authFetch,
    execStatusFilter,
    execPaymentFilter,
    execPocFilter,
    execProductFilter,
    execDateFilter,
    execMonthFilter,
    execSearch,
  ]);

  useEffect(() => {
    if (!session?.token || !isAdmin) return;
    if (activePage !== "execution" && activePage !== "invoices") return;
    fetchExecutionsList();
  }, [session?.token, isAdmin, activePage, fetchExecutionsList]);

  function handlePickDbCreator(creatorId) {
    setExecSelectedCreatorId(creatorId);
    const found = creators.find((c) => c._id === creatorId);
    if (found) {
      setExecCreatorName(found.fullName || found.username);
      setExecCreatorHandle(found.username);
      setExecCreatorLink(
        found.profileUrl || `https://www.instagram.com/${found.username}/`
      );
    }
  }

  function resetCreatorEntryFields() {
    setExecSelectedCreatorId("");
    setExecCreatorName("");
    setExecCreatorHandle("");
    setExecCreatorLink("");
    setExecDeliverable("1 Reel");
    setExecContentLink("");
    setExecAmount("");
    setExecStatus("In Progress");
    setExecPayment("Unpaid");
  }

  function buildCurrentCreatorPayload() {
    let finalName = execCreatorName.trim();
    let finalHandle = execCreatorHandle.trim().replace(/^@+/, "");
    let finalLink = execCreatorLink.trim();
    let creatorId = null;

    if (execCreatorSource === "db" && execSelectedCreatorId) {
      const found = creators.find((c) => c._id === execSelectedCreatorId);
      if (found) {
        creatorId = found._id;
        if (!finalName) finalName = found.fullName || found.username;
        if (!finalHandle) finalHandle = found.username;
        if (!finalLink) {
          finalLink =
            found.profileUrl || `https://www.instagram.com/${found.username}/`;
        }
      }
    }

    if (!finalName || !finalLink) {
      return null;
    }

    return {
      creatorId,
      creatorName: finalName,
      creatorHandle: finalHandle,
      creatorLink: finalLink,
      deliverable: execDeliverable.trim() || "1 Reel",
      contentLink: execContentLink.trim(),
      agreedAmount: Number(execAmount) || 0,
      executionStatus: execStatus,
      paymentStatus: execPayment,
    };
  }

  function handleStageCreatorToDraft() {
    setBanner(null);
    const entry = buildCurrentCreatorPayload();
    if (!entry) {
      setBanner({
        type: "error",
        text: "Select a creator from DB or enter both Creator Name and Link.",
      });
      return;
    }
    setExecDraftCreators((prev) => [
      ...prev,
      { ...entry, _tempId: Date.now() + Math.random() },
    ]);
    resetCreatorEntryFields();
  }

  async function handleAppendToExistingExecution(executionId) {
    if (!isAdmin) return;
    setBanner(null);
    const entry = buildCurrentCreatorPayload();
    if (!entry) {
      setBanner({
        type: "error",
        text: "Fill in a creator (from DB or manual Name & Link) first, then click Add to Campaign.",
      });
      return;
    }

    setSubmittingExecution(true);
    try {
      const res = await authFetch(`/api/executions/${executionId}/creators`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(entry),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to add creator to campaign.",
        });
        return;
      }

      setExecutions((prev) =>
        prev.map((ex) => (ex._id === executionId ? data.execution : ex))
      );
      resetCreatorEntryFields();
      setAppendTargetExecutionId("");
      setBanner({
        type: "success",
        text: `Added ${entry.creatorName} to "${data.execution.campaignName}"`,
      });
    } finally {
      setSubmittingExecution(false);
    }
  }

  async function handleExecutionSubmit(e) {
    e.preventDefault();
    if (!isAdmin) return;
    setBanner(null);

    if (!execCampaign.trim()) {
      setBanner({ type: "error", text: "Enter a campaign name." });
      return;
    }

    const currentEntry = buildCurrentCreatorPayload();
    const listToSave =
      execDraftCreators.length > 0
        ? [...execDraftCreators, ...(currentEntry ? [currentEntry] : [])]
        : currentEntry
        ? [currentEntry]
        : [];

    if (listToSave.length === 0) {
      setBanner({
        type: "error",
        text: "Add at least one creator (from DB or manual Name & Link).",
      });
      return;
    }

    setSubmittingExecution(true);
    try {
      const res = await authFetch("/api/executions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignName: execCampaign.trim(),
          brandName: execBrand.trim(),
          pocName: execPoc.trim(),
          productName: execProduct.trim(),
          executionDate: execDate || new Date().toISOString().slice(0, 10),
          creators: listToSave,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to save execution.",
        });
        return;
      }

      setExecutions((prev) => [data.execution, ...prev]);
      setExecCampaign("");
      setExecBrand("");
      setExecPoc("");
      setExecProduct("");
      setExecDate(new Date().toISOString().slice(0, 10));
      setExecDraftCreators([]);
      resetCreatorEntryFields();
      setBanner({
        type: "success",
        text: `Saved "${data.execution.campaignName}" with ${data.execution.creators.length} creator(s)`,
      });
    } finally {
      setSubmittingExecution(false);
    }
  }

  async function handleUpdateExecutionEntry(executionId, entryId, patch) {
    if (!isAdmin) return;
    const res = await authFetch(
      `/api/executions/${executionId}/creators/${entryId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setBanner({ type: "error", text: data.error || "Could not update row." });
      return;
    }
    setExecutions((prev) =>
      prev.map((ex) => (ex._id === executionId ? data.execution : ex))
    );
  }

  function handleRemoveExecutionEntry(executionId, entryId, creatorName) {
    if (!isAdmin) return;
    setConfirmModal({
      title: "Remove Creator from Campaign",
      message: `Remove ${creatorName} from this execution campaign?`,
      confirmLabel: "Remove Creator",
      onConfirm: async () => {
        const res = await authFetch(
          `/api/executions/${executionId}/creators/${entryId}`,
          { method: "DELETE" }
        );
        const data = await res.json();
        if (!res.ok) {
          setBanner({
            type: "error",
            text: data.error || "Failed to remove creator.",
          });
          return;
        }
        setExecutions((prev) =>
          prev.map((ex) => (ex._id === executionId ? data.execution : ex))
        );
      },
    });
  }

  function handleDeleteExecution(execution) {
    if (!isAdmin) return;
    setConfirmModal({
      title: "Delete Campaign Execution",
      message: `Delete campaign "${execution.campaignName}" and all of its creator entries?`,
      confirmLabel: "Delete Campaign",
      onConfirm: async () => {
        const res = await authFetch(`/api/executions/${execution._id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          setBanner({ type: "error", text: "Failed to delete campaign." });
          return;
        }
        setExecutions((prev) => prev.filter((x) => x._id !== execution._id));
        setBanner({
          type: "success",
          text: `Deleted "${execution.campaignName}"`,
        });
      },
    });
  }

  // Invoice Canvas handlers
  const fetchInvoicesList = useCallback(async () => {
    if (!session?.token || !isAdmin) return;
    setLoadingInvoices(true);
    try {
      const res = await authFetch("/api/invoices");
      if (!res.ok) return;
      const data = await res.json();
      setInvoices(data.invoices || []);
    } catch (err) {
      console.error("Failed to fetch invoices:", err);
    } finally {
      setLoadingInvoices(false);
    }
  }, [session?.token, isAdmin, authFetch]);

  useEffect(() => {
    if (!session?.token || !isAdmin || activePage !== "invoices") return;
    fetchInvoicesList();
  }, [session?.token, isAdmin, activePage, fetchInvoicesList]);

  function loadInvoiceIntoCanvas(inv) {
    const blank = createBlankInvoiceForm();
    const fallbackBillTo =
      inv.billToDetails ||
      [
        inv.billToCompany ? `Customer Name : ${inv.billToCompany}` : "",
        inv.billToName ? `Contact Person : ${inv.billToName}` : "",
        inv.billToTaxId ? `GSTIN / Tax ID : ${inv.billToTaxId}` : "",
        inv.billToAddress ? `Billing Address : ${inv.billToAddress}` : "",
      ]
        .filter(Boolean)
        .join("\n") ||
      DEFAULT_BILL_TO_TEXT;

    setInvoiceForm({
      _id: inv._id,
      invoiceNumber: inv.invoiceNumber || blank.invoiceNumber,
      invoiceDate: inv.invoiceDate || new Date().toISOString().slice(0, 10),
      dueDate: inv.dueDate || "",
      status: inv.status || "Draft",
      fromCompany: inv.fromCompany || blank.fromCompany,
      fromDetails: inv.fromDetails || blank.fromDetails,
      billToDetails: fallbackBillTo,
      billToName: inv.billToName || "",
      billToCompany: inv.billToCompany || "",
      billToAddress: inv.billToAddress || "",
      billToTaxId: inv.billToTaxId || "",
      campaignRef: inv.campaignRef || "",
      items:
        Array.isArray(inv.items) && inv.items.length > 0
          ? inv.items.map((it, idx) => ({
              _rowId: it._id || `row-${idx}-${Date.now()}`,
              description: it.description || "",
              creatorName: it.creatorName || "",
              creatorUrl: it.creatorUrl || "",
              qty: Number(it.qty) || 1,
              rate: Number(it.rate) || 0,
              amount: Number(it.amount) || 0,
            }))
          : blank.items,
      reimbursementLabel: inv.reimbursementLabel || blank.reimbursementLabel,
      reimbursementAmount: Number(inv.reimbursementAmount) || 0,
      taxLabel: inv.taxLabel || "IGST",
      taxRate: inv.taxRate !== undefined ? Number(inv.taxRate) : 18,
      currencySymbol: inv.currencySymbol || "₹",
      bankDetails: inv.bankDetails || blank.bankDetails,
      signatoryName: inv.signatoryName || blank.signatoryName,
      terms: inv.terms || blank.terms,
    });
  }

  function handleImportFromExecution(executionId) {
    const ex = executions.find((x) => x._id === executionId);
    if (!ex) return;

    const mappedItems = (ex.creators || []).map((row, idx) => {
      const fee = Number(row.agreedAmount) || 0;
      return {
        _rowId: `exec-row-${idx}-${Date.now()}`,
        description: `${ex.campaignName} — ${row.deliverable || "Deliverable"}`,
        creatorName: row.creatorName || "",
        creatorUrl:
          row.creatorLink ||
          (row.creatorHandle
            ? `https://www.instagram.com/${row.creatorHandle}/`
            : ""),
        qty: 1,
        rate: fee,
        amount: fee,
      };
    });

    setInvoiceForm((prev) => {
      const currentBillTo = prev.billToDetails || DEFAULT_BILL_TO_TEXT;
      const updatedBillTo =
        ex.brandName && /Customer Name :-?\s*$/m.test(currentBillTo)
          ? currentBillTo.replace(
              /(Customer Name :-?\s*)$/m,
              `Customer Name : ${ex.brandName}`
            )
          : currentBillTo;

      return {
        ...prev,
        campaignRef: ex.campaignName,
        billToCompany: ex.brandName || prev.billToCompany,
        billToDetails: updatedBillTo,
        items: mappedItems.length > 0 ? mappedItems : prev.items,
      };
    });
    setBanner({
      type: "success",
      text: `Imported ${mappedItems.length} item(s) from "${ex.campaignName}"`,
    });
  }

  function handleInvoiceLineChange(rowId, field, value) {
    setInvoiceForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item._rowId !== rowId) return item;
        const next = { ...item, [field]: value };
        if (field === "qty" || field === "rate") {
          const q = Math.max(0, Number(next.qty) || 0);
          const r = Math.max(0, Number(next.rate) || 0);
          next.amount = q * r;
        }
        return next;
      }),
    }));
  }

  function handleAddInvoiceLine() {
    setInvoiceForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          _rowId: `row-${Date.now()}-${Math.random()}`,
          description: "",
          creatorName: "",
          creatorUrl: "",
          qty: 1,
          rate: 0,
          amount: 0,
        },
      ],
    }));
  }

  const invoiceTotals = useMemo(() => {
    const itemsSubtotal = (invoiceForm.items || []).reduce(
      (sum, item) => sum + (Number(item.amount) || 0),
      0
    );
    const reimb = Number(invoiceForm.reimbursementAmount) || 0;
    const taxableBase = Math.max(0, itemsSubtotal + reimb);
    const taxAmount = (taxableBase * (Number(invoiceForm.taxRate) || 0)) / 100;
    const grandTotal = taxableBase + taxAmount;
    return { itemsSubtotal, reimb, taxAmount, grandTotal };
  }, [invoiceForm.items, invoiceForm.reimbursementAmount, invoiceForm.taxRate]);

  async function handleSaveInvoice(e) {
    e.preventDefault();
    if (!isAdmin) return;
    setBanner(null);

    if (!invoiceForm.invoiceNumber.trim()) {
      setBanner({ type: "error", text: "Enter an invoice number." });
      return;
    }

    setSavingInvoice(true);
    try {
      const payload = {
        invoiceNumber: invoiceForm.invoiceNumber.trim(),
        invoiceDate: invoiceForm.invoiceDate,
        dueDate: invoiceForm.dueDate,
        status: invoiceForm.status,
        fromCompany: invoiceForm.fromCompany,
        fromDetails: invoiceForm.fromDetails,
        billToDetails: invoiceForm.billToDetails,
        billToName: invoiceForm.billToName,
        billToCompany: invoiceForm.billToCompany,
        billToAddress: invoiceForm.billToAddress,
        billToTaxId: invoiceForm.billToTaxId,
        campaignRef: invoiceForm.campaignRef,
        items: invoiceForm.items,
        reimbursementLabel: invoiceForm.reimbursementLabel,
        reimbursementAmount: Number(invoiceForm.reimbursementAmount) || 0,
        taxLabel: invoiceForm.taxLabel || "IGST",
        taxRate: Number(invoiceForm.taxRate) || 0,
        currencySymbol: invoiceForm.currencySymbol || "₹",
        bankDetails: invoiceForm.bankDetails,
        signatoryName: invoiceForm.signatoryName,
        terms: invoiceForm.terms,
      };

      const isExisting = Boolean(invoiceForm._id);
      const res = await authFetch(
        isExisting ? `/api/invoices/${invoiceForm._id}` : "/api/invoices",
        {
          method: isExisting ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to save invoice.",
        });
        return;
      }

      const saved = data.invoice;
      setInvoices((prev) => [saved, ...prev.filter((x) => x._id !== saved._id)]);
      setInvoiceForm((prev) => ({ ...prev, _id: saved._id }));
      setBanner({
        type: "success",
        text: `Saved invoice ${saved.invoiceNumber}`,
      });
    } finally {
      setSavingInvoice(false);
    }
  }

  function handleDeleteInvoice(inv) {
    if (!isAdmin) return;
    setConfirmModal({
      title: "Delete Invoice",
      message: `Delete saved invoice ${inv.invoiceNumber}?`,
      confirmLabel: "Delete Invoice",
      onConfirm: async () => {
        const res = await authFetch(`/api/invoices/${inv._id}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          setBanner({ type: "error", text: "Failed to delete invoice." });
          return;
        }
        setInvoices((prev) => prev.filter((x) => x._id !== inv._id));
        if (invoiceForm._id === inv._id) {
          setInvoiceForm(createBlankInvoiceForm());
        }
        setBanner({ type: "success", text: `Deleted ${inv.invoiceNumber}` });
      },
    });
  }

  async function addCategoryToDb(rawName) {
    if (!isAdmin) return;
    const trimmed = String(rawName || "").trim();
    if (!trimmed) return;

    const res = await authFetch("/api/creators/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBanner({
        type: "error",
        text: data.error || "Could not add category.",
      });
      throw new Error(data.error);
    }
    if (Array.isArray(data.categories)) {
      setCategoryOptions(data.categories);
    }
    setSelectedCategories((prev) =>
      prev.includes(trimmed) ? prev : [...prev, trimmed]
    );
    setBanner({ type: "success", text: `Added "${trimmed}"` });
  }

  async function handleCategoryPageSubmit(e) {
    e.preventDefault();
    if (!isAdmin) return;
    if (!newCategoryName.trim()) {
      setBanner({ type: "error", text: "Enter a category name." });
      return;
    }
    setAddingCategory(true);
    try {
      await addCategoryToDb(newCategoryName);
      setNewCategoryName("");
    } finally {
      setAddingCategory(false);
    }
  }

  async function handleCreatorSubmit(e) {
    e.preventDefault();
    setBanner(null);

    if (!url.trim()) {
      setBanner({ type: "error", text: "Enter an Instagram URL or @handle." });
      return;
    }
    if (selectedCategories.length === 0) {
      setBanner({ type: "error", text: "Select at least one category." });
      return;
    }
    if (selectedLanguages.length === 0) {
      setBanner({ type: "error", text: "Select at least one language." });
      return;
    }

    setSubmittingCreator(true);
    try {
      const res = await authFetch("/api/creators/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
          categories: selectedCategories,
          languages: selectedLanguages,
          tiers: selectedTiers,
          regions: selectedRegions,
          forceRefresh,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to save creator.",
        });
        return;
      }

      const saved = data.creator;
      setCreators((prev) => [saved, ...prev.filter((c) => c._id !== saved._id)]);
      setUrl("");
      setEmail("");
      setPhone("");
      setForceRefresh(false);
      setBanner({
        type: "success",
        text: data.cached
          ? `Updated @${saved.username}`
          : `Saved @${saved.username}`,
      });
    } catch (err) {
      setBanner({ type: "error", text: err.message || "Network error." });
    } finally {
      setSubmittingCreator(false);
    }
  }

  async function handleRefreshStale() {
    setBanner(null);
    setRefreshingStale(true);
    try {
      const res = await authFetch("/api/creators/refresh-stale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 30 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to refresh stale creators.",
        });
        return;
      }
      await fetchCreatorsList();
      setBanner({
        type: "success",
        text: `Refreshed ${data.refreshedCount} creator(s) older than ${data.days} days`,
      });
    } finally {
      setRefreshingStale(false);
    }
  }

  function openEditModal(creator) {
    setEditingCreator(creator);
    setEditUsername(creator.username || "");
    setEditProfileUrl(
      creator.profileUrl ||
        (creator.username ? `https://www.instagram.com/${creator.username}/` : "")
    );
    setEditEmail(creator.email || "");
    setEditPhone(creator.phone || "");
    setEditCategories(creator.categories || []);
    setEditLanguages(creator.languages || []);
    setEditTiers(creator.tiers || (creator.tier ? [creator.tier] : []));
    setEditRegions(creator.regions || []);
  }

  function handleEditUsernameChange(nextVal) {
    const prevClean = (editingCreator?.username || "").trim().toLowerCase();
    const prevDefaultUrl = prevClean
      ? `https://www.instagram.com/${prevClean}/`
      : "";
    const currentDefaultUrl = editUsername.trim()
      ? `https://www.instagram.com/${editUsername
          .trim()
          .replace(/^@/, "")
          .toLowerCase()}/`
      : "";

    setEditUsername(nextVal);

    const trimmedUrl = editProfileUrl.trim();
    if (
      !trimmedUrl ||
      trimmedUrl === prevDefaultUrl ||
      trimmedUrl === currentDefaultUrl
    ) {
      const cleanNext = nextVal.trim().replace(/^@/, "").toLowerCase();
      setEditProfileUrl(
        cleanNext ? `https://www.instagram.com/${cleanNext}/` : ""
      );
    }
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editingCreator) return;

    const patch = {};

    const cleanUsername = editUsername.trim().replace(/^@/, "").toLowerCase();
    if (cleanUsername !== (editingCreator.username || "").toLowerCase()) {
      if (!cleanUsername) {
        setBanner({ type: "error", text: "Username cannot be empty." });
        return;
      }
      patch.username = cleanUsername;
    }

    const nextProfileUrl = editProfileUrl.trim();
    if (nextProfileUrl !== (editingCreator.profileUrl || "").trim()) {
      if (!nextProfileUrl) {
        setBanner({ type: "error", text: "Profile link cannot be empty." });
        return;
      }
      patch.profileUrl = nextProfileUrl;
    }

    const nextEmail = editEmail.trim() || null;
    if (nextEmail !== (editingCreator.email || null)) {
      patch.email = nextEmail;
    }

    const nextPhone = editPhone.trim() || null;
    if (nextPhone !== (editingCreator.phone || null)) {
      patch.phone = nextPhone;
    }

    if (!arraysEqual(editCategories, editingCreator.categories || [])) {
      patch.categories = editCategories;
    }

    if (!arraysEqual(editLanguages, editingCreator.languages || [])) {
      patch.languages = editLanguages;
    }

    const initialTiers =
      editingCreator.tiers || (editingCreator.tier ? [editingCreator.tier] : []);
    if (!arraysEqual(editTiers, initialTiers)) {
      patch.tiers = editTiers;
    }

    if (!arraysEqual(editRegions, editingCreator.regions || [])) {
      patch.regions = editRegions;
    }

    if (Object.keys(patch).length === 0) {
      setEditingCreator(null);
      return;
    }

    setSavingEdit(true);
    try {
      const res = await authFetch(`/api/creators/${editingCreator._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({
          type: "error",
          text: data.error || "Failed to update creator.",
        });
        return;
      }

      setCreators((prev) =>
        prev.map((c) => (c._id === data.creator._id ? data.creator : c))
      );
      setEditingCreator(null);
      setBanner({ type: "success", text: `Updated @${data.creator.username}` });
    } finally {
      setSavingEdit(false);
    }
  }

  function handleDeleteCreator(creator) {
    setConfirmModal({
      title: "Delete Creator",
      message: `Remove @${creator.username} from your creators roster?`,
      confirmLabel: "Delete Creator",
      onConfirm: async () => {
        const res = await authFetch(`/api/creators/${creator._id}`, {
          method: "DELETE",
        });
        const data = await res.json();
        if (!res.ok) {
          setBanner({
            type: "error",
            text: data.error || "Failed to delete creator.",
          });
          return;
        }

        setCreators((prev) => prev.filter((c) => c._id !== creator._id));
        setSelectedCreatorIds((prev) => prev.filter((id) => id !== creator._id));
        setBanner({ type: "success", text: `Deleted @${creator.username}` });
      },
    });
  }

  function getCreatorTiers(creator) {
    if (Array.isArray(creator.tiers) && creator.tiers.length > 0) {
      return creator.tiers;
    }
    return creator.tier ? [creator.tier] : ["micro"];
  }

  const visibleCreatorsOnCreatorsPage = useMemo(() => {
    const raw = creatorsPageSearch.trim().toLowerCase();
    if (!raw) return creators;
    const token = normalizeSearchToken(raw);

    return creators.filter((c) => {
      const name = String(c.fullName || "").toLowerCase();
      const handle = String(c.username || "").toLowerCase();
      const profile = String(c.profileUrl || "").toLowerCase();
      return (
        name.includes(raw) ||
        handle.includes(raw) ||
        profile.includes(raw) ||
        (token &&
          (name.includes(token) ||
            handle.includes(token) ||
            profile.includes(token)))
      );
    });
  }, [creators, creatorsPageSearch]);

  const filteredCategories = useMemo(() => {
    const q = categoryTableFilter.trim().toLowerCase();
    if (!q) return categoryOptions;
    return categoryOptions.filter((c) => c.toLowerCase().includes(q));
  }, [categoryOptions, categoryTableFilter]);

  const groupedTableSections = useMemo(() => {
    if (groupBy === "none") {
      return [{ title: "Search Results", items: creators }];
    }

    if (groupBy === "tier") {
      const map = new Map();
      TIER_ORDER.forEach((t) => map.set(t, []));
      creators.forEach((c) => {
        getCreatorTiers(c).forEach((t) => {
          if (!map.has(t)) map.set(t, []);
          map.get(t).push(c);
        });
      });
      return Array.from(map.entries())
        .filter(([, items]) => items.length > 0)
        .map(([title, items]) => ({ title: `${title} Tier`, items }));
    }

    if (groupBy === "category") {
      const map = new Map();
      creators.forEach((c) => {
        const cats =
          Array.isArray(c.categories) && c.categories.length > 0
            ? c.categories
            : ["Uncategorized"];
        cats.forEach((cat) => {
          if (!map.has(cat)) map.set(cat, []);
          map.get(cat).push(c);
        });
      });
      return Array.from(map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([title, items]) => ({ title, items }));
    }

    if (groupBy === "language") {
      const map = new Map();
      creators.forEach((c) => {
        const langs =
          Array.isArray(c.languages) && c.languages.length > 0
            ? c.languages
            : ["Unspecified"];
        langs.forEach((lang) => {
          if (!map.has(lang)) map.set(lang, []);
          map.get(lang).push(c);
        });
      });
      return Array.from(map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([title, items]) => ({ title, items }));
    }

    if (groupBy === "region") {
      const map = new Map();
      creators.forEach((c) => {
        const regs =
          Array.isArray(c.regions) && c.regions.length > 0
            ? c.regions
            : ["Unspecified"];
        regs.forEach((reg) => {
          if (!map.has(reg)) map.set(reg, []);
          map.get(reg).push(c);
        });
      });
      return Array.from(map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([title, items]) => ({ title, items }));
    }

    return [{ title: "Search Results", items: creators }];
  }, [creators, groupBy]);

  const creatorsForSheet = useMemo(() => {
    if (selectedCreatorIds.length > 0) {
      const set = new Set(selectedCreatorIds);
      return creators.filter((c) => set.has(c._id));
    }
    return creators;
  }, [creators, selectedCreatorIds]);

  function buildBrandSheetRows(list) {
    const headers = ["Creator Name", "Instagram URL", "Followers", "Tiers"];
    if (includeCategoryCol) headers.push("Categories");
    if (includeLanguageCol) headers.push("Languages");
    if (includeRegionCol) headers.push("Regions");
    if (includeContactCol) headers.push("Contact");

    const rows = list.map((c) => {
      const row = [
        c.fullName || c.username,
        c.profileUrl || `https://www.instagram.com/${c.username}/`,
        roundFollowersClean(c.followersCount),
        getCreatorTiers(c).join(", "),
      ];

      if (includeCategoryCol) {
        if (filterCategory && filterCategory !== "all") {
          const matched = (c.categories || []).find(
            (cat) => cat.toLowerCase() === filterCategory.toLowerCase()
          );
          row.push(matched || filterCategory);
        } else {
          row.push((c.categories || []).join(", "));
        }
      }

      if (includeLanguageCol) {
        row.push((c.languages || []).join(", "));
      }

      if (includeRegionCol) {
        row.push((c.regions || []).join(", "));
      }

      if (includeContactCol) {
        row.push(formatContactDisplay(c));
      }

      return row;
    });

    return { headers, rows };
  }

  function handleDownloadCSV() {
    if (creatorsForSheet.length === 0) {
      setBanner({ type: "error", text: "No creators to export." });
      return;
    }
    const { headers, rows } = buildBrandSheetRows(creatorsForSheet);
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv =
      "\uFEFF" +
      [headers, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const linkUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = linkUrl;
    a.download = `VEXLYTIC_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(linkUrl);
    setBanner({
      type: "success",
      text: `Exported ${creatorsForSheet.length} creator(s) to CSV`,
    });
  }

  async function handleSendToGoogleSheets() {
    if (creatorsForSheet.length === 0) {
      setBanner({ type: "error", text: "No creators to send to Google Sheets." });
      return;
    }
    const { headers, rows } = buildBrandSheetRows(creatorsForSheet);
    const cleanCell = (v) =>
      String(v ?? "").replace(/\t/g, " ").replace(/\r?\n|\r/g, " ");
    const tsv = [headers, ...rows]
      .map((r) => r.map(cleanCell).join("\t"))
      .join("\n");

    try {
      await navigator.clipboard.writeText(tsv);
      window.open("https://sheets.new", "_blank", "noopener,noreferrer");
      setBanner({
        type: "success",
        text: `Copied ${creatorsForSheet.length} row(s) — paste into Google Sheets`,
      });
    } catch {
      handleDownloadCSV();
    }
  }

  function toggleRowCheckbox(id) {
    setSelectedCreatorIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  const allVisibleSelected =
    creators.length > 0 && selectedCreatorIds.length === creators.length;

  function toggleSelectAllRows() {
    if (allVisibleSelected) {
      setSelectedCreatorIds([]);
    } else {
      setSelectedCreatorIds(creators.map((c) => c._id));
    }
  }

  if (!session?.token) {
    return (
      <div className="vx-auth-page">
        <div className="vx-auth-box">
          <div className="vx-brand-mark">VEXLYTIC</div>
          <p className="vx-tagline">Decode creators. Skip the noise.</p>

          <div className="vx-auth-tabs">
            <button
              type="button"
              className={`vx-auth-tab ${authMode === "login" ? "is-active" : ""}`}
              onClick={() => {
                setAuthMode("login");
                setAuthError("");
                setAuthNotice("");
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`vx-auth-tab ${
                authMode === "register" ? "is-active" : ""
              }`}
              onClick={() => {
                setAuthMode("register");
                setAuthError("");
                setAuthNotice("");
              }}
            >
              Create Account
            </button>
          </div>

          {authError && <div className="vx-auth-error">{authError}</div>}
          {authNotice && <div className="vx-auth-notice">{authNotice}</div>}

          <form onSubmit={handleAuthSubmit} className="vx-auth-form">
            <div className="vx-field">
              <label className="vx-label">Username</label>
              <input
                type="text"
                className="vx-input"
                value={authUsername}
                onChange={(e) => setAuthUsername(e.target.value)}
                required
              />
            </div>

            {authMode === "register" && (
              <div className="vx-field">
                <label className="vx-label">Email (Optional)</label>
                <input
                  type="email"
                  className="vx-input"
                  placeholder="For approval notification"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                />
              </div>
            )}

            <div className="vx-field">
              <label className="vx-label">Password</label>
              <input
                type="password"
                className="vx-input"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="submit"
              className="vx-btn vx-btn-orange vx-auth-btn"
              disabled={authSubmitting}
            >
              {authSubmitting
                ? "..."
                : authMode === "login"
                ? "Sign In"
                : "Create Account"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems = [
    { id: "home", label: "Home" },
    ...(isAdmin ? [{ id: "categories", label: "Categories" }] : []),
    { id: "creators", label: "Creators" },
    { id: "search", label: "Search & Sheets" },
    ...(isAdmin
      ? [
          { id: "execution", label: "Execution" },
          { id: "invoices", label: "Invoices" },
          { id: "approvals", label: "Approvals" },
        ]
      : []),
  ];

  const homeIndexItems = isAdmin
    ? [
        { id: "categories", label: "Categories", arrow: "arrow-moss" },
        { id: "creators", label: "Creators", arrow: "arrow-orange" },
        { id: "search", label: "Search & Sheets", arrow: "arrow-moss" },
        { id: "execution", label: "Execution", arrow: "arrow-orange" },
        { id: "invoices", label: "Invoices", arrow: "arrow-moss" },
        { id: "approvals", label: "Account Approvals", arrow: "arrow-orange" },
      ]
    : [
        { id: "creators", label: "Creators", arrow: "arrow-orange" },
        { id: "search", label: "Search & Sheets", arrow: "arrow-moss" },
      ];

  return (
    <div className="vx-shell">
      <nav className="vx-topnav vx-no-print">
        <div className="vx-nav-left">
          <button
            type="button"
            className="vx-logo-btn"
            onClick={() => setActivePage("home")}
          >
            VEXLYTIC
          </button>

          <div className="vx-nav-links">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`vx-nav-link ${
                  activePage === item.id ? "is-active" : ""
                }`}
                onClick={() => {
                  setBanner(null);
                  setActivePage(item.id);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="vx-nav-right">
          <span className="vx-nav-user">@{session.user?.username}</span>
          <button
            type="button"
            className="vx-btn-signout"
            onClick={() => handleSignOut(false)}
          >
            Sign Out
          </button>
        </div>
      </nav>

      <main className="vx-main">
        {banner && (
          <div className={`vx-banner vx-banner-${banner.type} vx-no-print`}>
            <span>{banner.text}</span>
            <button
              type="button"
              className="vx-banner-x"
              onClick={() => setBanner(null)}
            >
              ×
            </button>
          </div>
        )}

        {activePage === "home" && (
          <section className="vx-home">
            <h1 className="vx-welcome">
              Welcome back, <span>@{session.user?.username}</span>
            </h1>

            <div className="vx-index-list">
              {homeIndexItems.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  className="vx-index-row"
                  onClick={() => setActivePage(item.id)}
                >
                  <span className="vx-index-title">
                    {String(idx + 1).padStart(2, "0")} / {item.label}
                  </span>
                  <span className={`vx-index-arrow ${item.arrow}`}>→</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {activePage === "invoices" && isAdmin && (
          <section className="vx-page">
            <div className="vx-page-head vx-no-print">
              <h2>Tax Invoice Canvas</h2>
              <div className="vx-invoice-toolbar-actions">
                <button
                  type="button"
                  className="vx-btn vx-btn-ghost vx-btn-sm"
                  onClick={() => setInvoiceForm(createBlankInvoiceForm())}
                >
                  + New Invoice
                </button>
                <button
                  type="button"
                  className="vx-btn vx-btn-moss vx-btn-sm"
                  onClick={() => window.print()}
                >
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  className="vx-btn vx-btn-orange vx-btn-sm"
                  disabled={savingInvoice}
                  onClick={handleSaveInvoice}
                >
                  {savingInvoice ? "Saving..." : "Save Invoice"}
                </button>
              </div>
            </div>

            <div className="vx-invoice-import-bar vx-no-print">
              <div className="vx-field">
                <label className="vx-label">Import from Execution Campaign</label>
                <select
                  className="vx-select"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleImportFromExecution(e.target.value);
                      e.target.value = "";
                    }
                  }}
                >
                  <option value="">
                    Select a campaign to pull deliverables...
                  </option>
                  {executions.map((ex) => (
                    <option key={ex._id} value={ex._id}>
                      {ex.campaignName}
                      {ex.brandName ? ` (${ex.brandName})` : ""} —{" "}
                      {(ex.creators || []).length} creator(s)
                    </option>
                  ))}
                </select>
              </div>

              <div className="vx-field">
                <label className="vx-label">
                  Saved Invoices ({invoices.length})
                </label>
                <select
                  className="vx-select"
                  value={invoiceForm._id || ""}
                  onChange={(e) => {
                    const found = invoices.find((x) => x._id === e.target.value);
                    if (found) loadInvoiceIntoCanvas(found);
                  }}
                >
                  <option value="">Unsaved Draft</option>
                  {invoices.map((inv) => (
                    <option key={inv._id} value={inv._id}>
                      {inv.invoiceNumber} —{" "}
                      {inv.billToCompany || inv.billToName || "Client"} (
                      {inv.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="vx-field">
                <label className="vx-label">Invoice Status</label>
                <select
                  className="vx-select"
                  value={invoiceForm.status}
                  onChange={(e) =>
                    setInvoiceForm((prev) => ({
                      ...prev,
                      status: e.target.value,
                    }))
                  }
                >
                  {INVOICE_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="vx-field">
                <label className="vx-label">Currency / Tax %</label>
                <div className="vx-inline-pair">
                  <input
                    type="text"
                    className="vx-input vx-input-xs"
                    value={invoiceForm.currencySymbol}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({
                        ...prev,
                        currencySymbol: e.target.value,
                      }))
                    }
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    className="vx-input"
                    placeholder="Tax %"
                    value={invoiceForm.taxRate}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({
                        ...prev,
                        taxRate: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>
            </div>

            <form onSubmit={handleSaveInvoice} className="vx-invoice-sheet">
              <div className="vx-inv-orange-bar">
                <span>TAX INVOICE</span>
              </div>

              <div className="vx-inv-top">
                <div className="vx-inv-brand-col">
                  <input
                    type="text"
                    className="vx-inv-title-input vx-hover-edit vx-no-print"
                    title="Hover & click to edit company name"
                    value={invoiceForm.fromCompany}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({
                        ...prev,
                        fromCompany: e.target.value,
                      }))
                    }
                  />
                  <div className="vx-inv-print-val vx-inv-title-print">
                    {invoiceForm.fromCompany}
                  </div>

                  <textarea
                    rows={2}
                    className="vx-inv-textarea vx-hover-edit vx-no-print"
                    title="Hover & click to edit address"
                    value={invoiceForm.fromDetails}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({
                        ...prev,
                        fromDetails: e.target.value,
                      }))
                    }
                  />
                  <div className="vx-inv-print-val vx-preline">
                    {invoiceForm.fromDetails}
                  </div>
                </div>

                <div className="vx-inv-meta-box">
                  <div className="vx-inv-meta-grid">
                    <label className="vx-label">Invoice No</label>
                    <input
                      type="text"
                      className="vx-input vx-input-sm vx-no-print"
                      value={invoiceForm.invoiceNumber}
                      onChange={(e) =>
                        setInvoiceForm((prev) => ({
                          ...prev,
                          invoiceNumber: e.target.value,
                        }))
                      }
                    />
                    <span className="vx-inv-print-val col-bold">
                      {invoiceForm.invoiceNumber || "—"}
                    </span>

                    <label className="vx-label">Date</label>
                    <input
                      type="date"
                      className="vx-input vx-input-sm vx-no-print"
                      value={invoiceForm.invoiceDate}
                      onChange={(e) =>
                        setInvoiceForm((prev) => ({
                          ...prev,
                          invoiceDate: e.target.value,
                        }))
                      }
                    />
                    <span className="vx-inv-print-val">
                      {invoiceForm.invoiceDate || "—"}
                    </span>

                    <label className="vx-label">Due Date</label>
                    <input
                      type="date"
                      className="vx-input vx-input-sm vx-no-print"
                      value={invoiceForm.dueDate}
                      onChange={(e) =>
                        setInvoiceForm((prev) => ({
                          ...prev,
                          dueDate: e.target.value,
                        }))
                      }
                    />
                    <span className="vx-inv-print-val">
                      {invoiceForm.dueDate || "—"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="vx-inv-parties">
                <div className="vx-inv-party-card">
                  <div className="vx-inv-sec-label">Bill To:</div>
                  <textarea
                    rows={6}
                    className="vx-inv-textarea vx-hover-edit vx-inv-bank-text vx-no-print"
                    title="Hover & click to edit client details or add PAN, TAN, GSTIN, etc."
                    value={invoiceForm.billToDetails ?? DEFAULT_BILL_TO_TEXT}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({
                        ...prev,
                        billToDetails: e.target.value,
                      }))
                    }
                  />
                  <div className="vx-inv-print-val vx-preline vx-inv-bank-text">
                    {invoiceForm.billToDetails ?? DEFAULT_BILL_TO_TEXT}
                  </div>
                </div>

                <div className="vx-inv-party-card">
                  <div className="vx-inv-sec-label vx-inv-orange-label">
                    From / Bank Details:
                  </div>
                  <textarea
                    rows={6}
                    className="vx-inv-textarea vx-hover-edit vx-inv-bank-text vx-no-print"
                    title="Hover & click to edit bank, GSTIN, or PAN details"
                    value={invoiceForm.bankDetails}
                    onChange={(e) =>
                      setInvoiceForm((prev) => ({
                        ...prev,
                        bankDetails: e.target.value,
                      }))
                    }
                  />
                  <div className="vx-inv-print-val vx-preline vx-inv-bank-text">
                    {invoiceForm.bankDetails}
                  </div>
                </div>
              </div>

              <div className="vx-sheet-wrap vx-inv-items-wrap">
                <table className="vx-sheet-table">
                  <thead>
                    <tr>
                      <th className="col-idx">#</th>
                      <th>Deliverable / Description</th>
                      <th>Creator</th>
                      <th className="vx-no-print">Social / Profile Link</th>
                      <th className="col-right">Qty</th>
                      <th className="col-right">
                        Rate ({invoiceForm.currencySymbol})
                      </th>
                      <th className="col-right">
                        Amount ({invoiceForm.currencySymbol})
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceForm.items.map((item, idx) => {
                      const creatorHref = resolveCreatorHref(
                        item.creatorUrl,
                        item.creatorName
                      );
                      return (
                        <tr key={item._rowId}>
                          <td className="col-idx">{idx + 1}</td>
                          <td>
                            <input
                              type="text"
                              className="vx-input vx-input-sm vx-hover-edit vx-no-print"
                              placeholder="e.g. 1 Reel + YT Shorts repost"
                              value={item.description}
                              onChange={(e) =>
                                handleInvoiceLineChange(
                                  item._rowId,
                                  "description",
                                  e.target.value
                                )
                              }
                            />
                            <span className="vx-inv-print-val">
                              {item.description || "—"}
                            </span>
                          </td>
                          <td>
                            <div className="vx-inv-creator-cell">
                              <input
                                type="text"
                                className="vx-input vx-input-sm vx-hover-edit vx-no-print"
                                placeholder="@handle or Name"
                                value={item.creatorName}
                                onChange={(e) =>
                                  handleInvoiceLineChange(
                                    item._rowId,
                                    "creatorName",
                                    e.target.value
                                  )
                                }
                              />
                              {creatorHref ? (
                                <a
                                  href={creatorHref}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="vx-table-link col-bold"
                                >
                                  {item.creatorName || item.creatorUrl}
                                </a>
                              ) : (
                                <span className="vx-inv-print-only col-bold">
                                  {item.creatorName || "—"}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="vx-no-print">
                            <input
                              type="text"
                              className="vx-input vx-input-sm"
                              placeholder="https://instagram.com/... or YouTube URL"
                              value={item.creatorUrl || ""}
                              onChange={(e) =>
                                handleInvoiceLineChange(
                                  item._rowId,
                                  "creatorUrl",
                                  e.target.value
                                )
                              }
                            />
                          </td>
                          <td className="col-right">
                            <input
                              type="number"
                              min="0"
                              className="vx-input vx-input-sm vx-num-input vx-hover-edit vx-no-print"
                              value={item.qty}
                              onChange={(e) =>
                                handleInvoiceLineChange(
                                  item._rowId,
                                  "qty",
                                  e.target.value
                                )
                              }
                            />
                            <span className="vx-inv-print-val">{item.qty}</span>
                          </td>
                          <td className="col-right">
                            <input
                              type="number"
                              min="0"
                              className="vx-input vx-input-sm vx-num-input vx-hover-edit vx-no-print"
                              value={item.rate}
                              onChange={(e) =>
                                handleInvoiceLineChange(
                                  item._rowId,
                                  "rate",
                                  e.target.value
                                )
                              }
                            />
                            <span className="vx-inv-print-val">
                              {Number(item.rate || 0).toLocaleString("en-IN")}
                            </span>
                          </td>
                          <td className="col-right col-bold">
                            {invoiceForm.currencySymbol}
                            {Number(item.amount || 0).toLocaleString("en-IN")}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="vx-inv-add-line vx-no-print">
                <button
                  type="button"
                  className="vx-btn vx-btn-ghost vx-btn-sm"
                  onClick={handleAddInvoiceLine}
                >
                  + Add Line Item
                </button>
              </div>

              <div className="vx-inv-summary-wrap">
                <div className="vx-inv-summary-box">
                  <div className="vx-inv-sum-row">
                    <span>Subtotal</span>
                    <strong>
                      {invoiceForm.currencySymbol}
                      {invoiceTotals.itemsSubtotal.toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </strong>
                  </div>

                  <div className="vx-inv-sum-row">
                    <input
                      type="text"
                      className="vx-input vx-input-xs vx-hover-edit vx-no-print"
                      style={{ flex: 1, width: "auto" }}
                      title="Hover & click to edit tax name (e.g. IGST, CGST)"
                      value={invoiceForm.taxLabel || "IGST"}
                      onChange={(e) =>
                        setInvoiceForm((prev) => ({
                          ...prev,
                          taxLabel: e.target.value,
                        }))
                      }
                    />
                    <span className="vx-inv-print-val col-bold">
                      {invoiceForm.taxLabel || "IGST"} (
                      {Number(invoiceForm.taxRate) || 0}%)
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      className="vx-input vx-input-sm vx-num-input vx-hover-edit vx-no-print"
                      title="Edit tax %"
                      value={invoiceForm.taxRate}
                      onChange={(e) =>
                        setInvoiceForm((prev) => ({
                          ...prev,
                          taxRate: e.target.value,
                        }))
                      }
                    />
                    <strong>
                      {invoiceForm.currencySymbol}
                      {invoiceTotals.taxAmount.toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </strong>
                  </div>

                  <div className="vx-inv-sum-row">
                    <input
                      type="text"
                      className="vx-input vx-input-xs vx-hover-edit vx-no-print"
                      style={{ flex: 1, width: "auto" }}
                      title="Hover & click to edit reimbursement label"
                      value={invoiceForm.reimbursementLabel}
                      onChange={(e) =>
                        setInvoiceForm((prev) => ({
                          ...prev,
                          reimbursementLabel: e.target.value,
                        }))
                      }
                    />
                    <span className="vx-inv-print-val">
                      {invoiceForm.reimbursementLabel}
                    </span>
                    <input
                      type="number"
                      className="vx-input vx-input-sm vx-num-input vx-hover-edit vx-no-print"
                      value={invoiceForm.reimbursementAmount}
                      onChange={(e) =>
                        setInvoiceForm((prev) => ({
                          ...prev,
                          reimbursementAmount: e.target.value,
                        }))
                      }
                    />
                    <strong>
                      {invoiceForm.currencySymbol}
                      {invoiceTotals.reimb.toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </strong>
                  </div>

                  <div className="vx-inv-sum-row vx-inv-grand-row">
                    <span>Total</span>
                    <strong>
                      {invoiceForm.currencySymbol}
                      {invoiceTotals.grandTotal.toLocaleString("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="vx-inv-sign-block">
                <div className="vx-inv-sign-script">Jaya</div>
                <input
                  type="text"
                  className="vx-inv-sign-label vx-hover-edit vx-no-print"
                  title="Hover & click to edit signatory label"
                  value={invoiceForm.signatoryName}
                  onChange={(e) =>
                    setInvoiceForm((prev) => ({
                      ...prev,
                      signatoryName: e.target.value,
                    }))
                  }
                />
                <div className="vx-inv-print-val col-bold">
                  {invoiceForm.signatoryName}
                </div>
              </div>

              <div className="vx-inv-terms-footer">
                <div className="vx-inv-sec-label">Terms and Conditions:</div>
                <textarea
                  rows={4}
                  className="vx-inv-textarea vx-hover-edit vx-inv-terms-text vx-no-print"
                  title="Hover & click to edit terms and conditions"
                  value={invoiceForm.terms}
                  onChange={(e) =>
                    setInvoiceForm((prev) => ({
                      ...prev,
                      terms: e.target.value,
                    }))
                  }
                />
                <div className="vx-inv-print-val vx-preline vx-inv-terms-text">
                  {invoiceForm.terms}
                </div>
              </div>
            </form>

            {!loadingInvoices && invoices.length > 0 && (
              <div className="vx-table-block vx-no-print">
                <div className="vx-subtable-heading">
                  <span>Saved Invoices</span>
                  <span className="vx-count-pill">{invoices.length}</span>
                </div>
                <div className="vx-sheet-wrap">
                  <table className="vx-sheet-table">
                    <thead>
                      <tr>
                        <th>Invoice #</th>
                        <th>Client / Campaign</th>
                        <th>Date</th>
                        <th>Status</th>
                        <th className="col-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map((inv) => (
                        <tr key={inv._id}>
                          <td className="col-bold">{inv.invoiceNumber}</td>
                          <td>
                            {inv.billToCompany || inv.campaignRef || "—"}
                          </td>
                          <td>{inv.invoiceDate || "—"}</td>
                          <td>
                            <span className="vx-pill-moss">{inv.status}</span>
                          </td>
                          <td className="col-right">
                            <div className="vx-row-actions">
                              <button
                                type="button"
                                className="vx-action-link"
                                onClick={() => loadInvoiceIntoCanvas(inv)}
                              >
                                Load
                              </button>
                              <button
                                type="button"
                                className="vx-action-link is-danger"
                                onClick={() => handleDeleteInvoice(inv)}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {activePage === "execution" && isAdmin && (
          <section className="vx-page">
            <div className="vx-page-head">
              <h2>Campaign & Execution</h2>
              <span className="vx-count-pill">{executions.length} campaigns</span>
            </div>

            <div className="vx-mode-toggle">
              <button
                type="button"
                className={`vx-group-pill ${
                  execCreatorSource === "db" ? "is-active" : ""
                }`}
                onClick={() => setExecCreatorSource("db")}
              >
                Select from Database
              </button>
              <button
                type="button"
                className={`vx-group-pill ${
                  execCreatorSource === "manual" ? "is-active" : ""
                }`}
                onClick={() => {
                  setExecCreatorSource("manual");
                  setExecSelectedCreatorId("");
                }}
              >
                + Add Creator Manually (Name & Link)
              </button>
            </div>

            <form className="vx-exec-form" onSubmit={handleExecutionSubmit}>
              <div className="vx-field">
                <label className="vx-label">Campaign Name</label>
                <input
                  type="text"
                  className="vx-input"
                  placeholder="e.g. Festive Creators Push"
                  value={execCampaign}
                  onChange={(e) => setExecCampaign(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Client / Brand</label>
                <input
                  type="text"
                  className="vx-input"
                  placeholder="Optional"
                  value={execBrand}
                  onChange={(e) => setExecBrand(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">POC Name</label>
                <input
                  type="text"
                  className="vx-input"
                  placeholder="Point of contact name"
                  value={execPoc}
                  onChange={(e) => setExecPoc(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Product Name</label>
                <input
                  type="text"
                  className="vx-input"
                  placeholder="Product name"
                  value={execProduct}
                  onChange={(e) => setExecProduct(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Date</label>
                <input
                  type="date"
                  className="vx-input"
                  value={execDate}
                  onChange={(e) => setExecDate(e.target.value)}
                />
              </div>

              {execCreatorSource === "db" ? (
                <div className="vx-field">
                  <label className="vx-label">Creator (Database)</label>
                  <select
                    className="vx-select"
                    value={execSelectedCreatorId}
                    onChange={(e) => handlePickDbCreator(e.target.value)}
                  >
                    <option value="">Choose creator from DB...</option>
                    {creators.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.fullName || c.username} (@{c.username})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div className="vx-field">
                    <label className="vx-label">Creator Name</label>
                    <input
                      type="text"
                      className="vx-input"
                      placeholder="Creator full name"
                      value={execCreatorName}
                      onChange={(e) => setExecCreatorName(e.target.value)}
                    />
                  </div>
                  <div className="vx-field">
                    <label className="vx-label">Creator Link</label>
                    <input
                      type="text"
                      className="vx-input"
                      placeholder="https://www.instagram.com/..."
                      value={execCreatorLink}
                      onChange={(e) => setExecCreatorLink(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div className="vx-field">
                <label className="vx-label">Deliverable</label>
                <input
                  type="text"
                  className="vx-input"
                  placeholder="e.g. 1 Reel + YT Shorts"
                  value={execDeliverable}
                  onChange={(e) => setExecDeliverable(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Brand Agreed Fee (₹)</label>
                <input
                  type="number"
                  min="0"
                  className="vx-input"
                  placeholder="0"
                  value={execAmount}
                  onChange={(e) => setExecAmount(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Execution Status</label>
                <select
                  className="vx-select"
                  value={execStatus}
                  onChange={(e) => setExecStatus(e.target.value)}
                >
                  {EXECUTION_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="vx-field">
                <label className="vx-label">Payment Status</label>
                <select
                  className="vx-select"
                  value={execPayment}
                  onChange={(e) => setExecPayment(e.target.value)}
                >
                  {PAYMENT_STATUS_OPTIONS.map((ps) => (
                    <option key={ps} value={ps}>
                      {ps}
                    </option>
                  ))}
                </select>
              </div>

              <div className="vx-field">
                <label className="vx-label">Live / Draft Link</label>
                <input
                  type="text"
                  className="vx-input"
                  placeholder="Optional"
                  value={execContentLink}
                  onChange={(e) => setExecContentLink(e.target.value)}
                />
              </div>

              <div className="vx-exec-actions-row">
                <button
                  type="button"
                  className="vx-btn vx-btn-ghost"
                  onClick={handleStageCreatorToDraft}
                >
                  + Stage Another Creator
                </button>
                <button
                  type="submit"
                  className="vx-btn vx-btn-orange"
                  disabled={submittingExecution}
                >
                  {submittingExecution ? "Saving..." : "Save Execution"}
                </button>
              </div>
            </form>

            {execDraftCreators.length > 0 && (
              <div className="vx-draft-box">
                <span className="vx-col-title">
                  Staged Creators ({execDraftCreators.length}):
                </span>
                <div className="vx-draft-pills">
                  {execDraftCreators.map((dc, idx) => (
                    <span key={dc._tempId || idx} className="vx-pill-moss">
                      {dc.creatorName} ({dc.deliverable} · ₹
                      {Number(dc.agreedAmount || 0).toLocaleString("en-IN")})
                      <button
                        type="button"
                        className="vx-pill-remove"
                        onClick={() =>
                          setExecDraftCreators((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="vx-exec-filters">
              <input
                type="text"
                className="vx-input"
                placeholder="Search campaign, brand, POC, product, creator..."
                value={execSearch}
                onChange={(e) => setExecSearch(e.target.value)}
              />

              <input
                type="text"
                className="vx-input"
                placeholder="Search by POC name..."
                value={execPocFilter}
                onChange={(e) => setExecPocFilter(e.target.value)}
              />

              <input
                type="text"
                className="vx-input"
                placeholder="Search by product name..."
                value={execProductFilter}
                onChange={(e) => setExecProductFilter(e.target.value)}
              />

              <input
                type="date"
                className="vx-input"
                title="Filter by exact date"
                value={execDateFilter}
                onChange={(e) => setExecDateFilter(e.target.value)}
              />

              <input
                type="month"
                className="vx-input"
                title="Filter by month"
                value={execMonthFilter}
                onChange={(e) => setExecMonthFilter(e.target.value)}
              />

              <select
                className="vx-select"
                value={execStatusFilter}
                onChange={(e) => setExecStatusFilter(e.target.value)}
              >
                <option value="all">All Execution Statuses</option>
                {EXECUTION_STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>

              <select
                className="vx-select"
                value={execPaymentFilter}
                onChange={(e) => setExecPaymentFilter(e.target.value)}
              >
                <option value="all">All Payment Statuses</option>
                {PAYMENT_STATUS_OPTIONS.map((ps) => (
                  <option key={ps} value={ps}>
                    {ps}
                  </option>
                ))}
              </select>
            </div>

            {loadingExecutions ? (
              <div className="vx-sheet-wrap">
                <table className="vx-sheet-table">
                  <tbody>
                    <tr>
                      <td className="vx-td-empty">Loading executions...</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : executions.length === 0 ? (
              <div className="vx-sheet-wrap">
                <table className="vx-sheet-table">
                  <tbody>
                    <tr>
                      <td className="vx-td-empty">No campaign executions yet</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              executions.map((ex) => {
                const totalFee = (ex.creators || []).reduce(
                  (sum, row) => sum + Number(row.agreedAmount || 0),
                  0
                );
                const isAddingMore = appendTargetExecutionId === ex._id;

                return (
                  <div key={ex._id} className="vx-table-block">
                    <div className="vx-exec-card-head">
                      <div>
                        <span className="vx-subtable-heading-title">
                          {ex.campaignName}
                        </span>
                        {ex.brandName && (
                          <span className="vx-creator-sub">
                            {" "}
                            · {ex.brandName}
                          </span>
                        )}
                        {ex.productName && (
                          <span className="vx-creator-sub">
                            {" "}
                            · Product: {ex.productName}
                          </span>
                        )}
                        {ex.pocName && (
                          <span className="vx-creator-sub">
                            {" "}
                            · POC: {ex.pocName}
                          </span>
                        )}
                        {ex.executionDate && (
                          <span className="vx-creator-sub">
                            {" "}
                            · {ex.executionDate}
                          </span>
                        )}
                      </div>

                      <div className="vx-exec-card-meta">
                        <span className="vx-count-pill">
                          {(ex.creators || []).length} creator(s)
                        </span>
                        <span className="vx-count-pill">
                          Total: ₹{totalFee.toLocaleString("en-IN")}
                        </span>
                        <button
                          type="button"
                          className="vx-btn vx-btn-ghost vx-btn-sm"
                          onClick={() =>
                            setAppendTargetExecutionId(
                              isAddingMore ? "" : ex._id
                            )
                          }
                        >
                          {isAddingMore ? "Close" : "+ Add Creator"}
                        </button>
                        <button
                          type="button"
                          className="vx-action-link is-danger"
                          onClick={() => handleDeleteExecution(ex)}
                        >
                          Delete Campaign
                        </button>
                      </div>
                    </div>

                    {isAddingMore && (
                      <div className="vx-append-bar">
                        <span className="vx-col-title">
                          Using current creator fields above:
                        </span>
                        <button
                          type="button"
                          className="vx-btn vx-btn-moss vx-btn-sm"
                          disabled={submittingExecution}
                          onClick={() =>
                            handleAppendToExistingExecution(ex._id)
                          }
                        >
                          {submittingExecution
                            ? "Adding..."
                            : `Add Creator to "${ex.campaignName}"`}
                        </button>
                      </div>
                    )}

                    <div className="vx-sheet-wrap">
                      <table className="vx-sheet-table">
                        <thead>
                          <tr>
                            <th>Creator</th>
                            <th>Deliverable</th>
                            <th>Fee</th>
                            <th>Execution</th>
                            <th>Payment</th>
                            <th>Live Link</th>
                            <th className="col-right">Remove</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(ex.creators || []).map((row) => (
                            <tr key={row._id}>
                              <td>
                                <div className="vx-creator-text">
                                  <a
                                    href={row.creatorLink}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="vx-creator-title"
                                  >
                                    {row.creatorName}
                                  </a>
                                  <span className="vx-creator-sub">
                                    {row.creatorHandle
                                      ? `@${row.creatorHandle}`
                                      : row.creatorId
                                      ? "From DB"
                                      : "Manual"}
                                  </span>
                                </div>
                              </td>
                              <td>{row.deliverable || "—"}</td>
                              <td className="col-bold">
                                ₹
                                {Number(row.agreedAmount || 0).toLocaleString(
                                  "en-IN"
                                )}
                              </td>
                              <td>
                                <select
                                  className="vx-select vx-select-sm"
                                  value={row.executionStatus}
                                  onChange={(e) =>
                                    handleUpdateExecutionEntry(
                                      ex._id,
                                      row._id,
                                      { executionStatus: e.target.value }
                                    )
                                  }
                                >
                                  {EXECUTION_STATUS_OPTIONS.map((st) => (
                                    <option key={st} value={st}>
                                      {st}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  className="vx-select vx-select-sm"
                                  value={row.paymentStatus}
                                  onChange={(e) =>
                                    handleUpdateExecutionEntry(
                                      ex._id,
                                      row._id,
                                      { paymentStatus: e.target.value }
                                    )
                                  }
                                >
                                  {PAYMENT_STATUS_OPTIONS.map((ps) => (
                                    <option key={ps} value={ps}>
                                      {ps}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                {row.contentLink ? (
                                  <a
                                    href={row.contentLink}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="vx-table-link"
                                  >
                                    Open Link
                                  </a>
                                ) : (
                                  "—"
                                )}
                              </td>
                              <td className="col-right">
                                <button
                                  type="button"
                                  className="vx-action-link is-danger"
                                  onClick={() =>
                                    handleRemoveExecutionEntry(
                                      ex._id,
                                      row._id,
                                      row.creatorName
                                    )
                                  }
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}

        {activePage === "approvals" && isAdmin && (
          <section className="vx-page">
            <div className="vx-page-head">
              <h2>Account Approvals</h2>
            </div>

            <div className="vx-sheet-wrap">
              <table className="vx-sheet-table">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="col-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingUsers ? (
                    <tr>
                      <td colSpan={5} className="vx-td-empty">
                        Loading...
                      </td>
                    </tr>
                  ) : usersList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="vx-td-empty">
                        No users found
                      </td>
                    </tr>
                  ) : (
                    usersList.map((u) => (
                      <tr key={u._id}>
                        <td className="col-bold">@{u.username}</td>
                        <td>{u.email || "—"}</td>
                        <td>{u.role}</td>
                        <td>
                          <span className="vx-pill-moss">{u.status}</span>
                        </td>
                        <td className="col-right">
                          {u.role === "admin" ? (
                            <span className="vx-creator-sub">Admin</span>
                          ) : (
                            <div className="vx-row-actions">
                              <button
                                type="button"
                                className="vx-action-link"
                                onClick={() =>
                                  handleUpdateUserStatus(u._id, "approved")
                                }
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="vx-action-link is-danger"
                                onClick={() =>
                                  handleUpdateUserStatus(u._id, "rejected")
                                }
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activePage === "categories" && isAdmin && (
          <section className="vx-page">
            <div className="vx-page-head">
              <h2>Categories</h2>
            </div>

            <form
              className="vx-horizontal-bar"
              onSubmit={handleCategoryPageSubmit}
            >
              <input
                type="text"
                className="vx-input vx-grow"
                placeholder="New category name"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
              />
              <button
                type="submit"
                className="vx-btn vx-btn-orange"
                disabled={addingCategory}
              >
                {addingCategory ? "Adding..." : "+ Add Category"}
              </button>
            </form>

            <div className="vx-table-toolbar">
              <input
                type="text"
                className="vx-input vx-table-search"
                placeholder="Filter categories..."
                value={categoryTableFilter}
                onChange={(e) => setCategoryTableFilter(e.target.value)}
              />
              <span className="vx-count-pill">
                {filteredCategories.length} categories
              </span>
            </div>

            <div className="vx-sheet-wrap">
              <table className="vx-sheet-table">
                <thead>
                  <tr>
                    <th className="col-idx">#</th>
                    <th>Category Name</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCategories.length === 0 ? (
                    <tr>
                      <td colSpan={2} className="vx-td-empty">
                        No categories found
                      </td>
                    </tr>
                  ) : (
                    filteredCategories.map((cat, idx) => (
                      <tr key={cat}>
                        <td className="col-idx">{idx + 1}</td>
                        <td className="col-bold">{cat}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activePage === "creators" && (
          <section className="vx-page">
            <div className="vx-page-head">
              <h2>Creators</h2>
            </div>

            <form className="vx-creator-bar-ext" onSubmit={handleCreatorSubmit}>
              <div className="vx-field">
                <label className="vx-label">Instagram URL / @Handle</label>
                <input
                  type="text"
                  className="vx-input"
                  placeholder="https://www.instagram.com/username/"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Email</label>
                <input
                  type="email"
                  className="vx-input"
                  placeholder="Optional"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Phone</label>
                <input
                  type="tel"
                  className="vx-input"
                  placeholder="Optional"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <MultiSelectDropdown
                label="Categories"
                placeholder="Select categories"
                options={categoryOptions}
                selected={selectedCategories}
                onChange={setSelectedCategories}
                allowCreate={isAdmin}
                onCreateOption={addCategoryToDb}
              />

              <MultiSelectDropdown
                label="Languages"
                placeholder="Select languages"
                options={languageOptions}
                selected={selectedLanguages}
                onChange={setSelectedLanguages}
              />

              <MultiSelectDropdown
                label="Tiers"
                placeholder="Select tiers"
                options={tierOptions}
                selected={selectedTiers}
                onChange={setSelectedTiers}
              />

              <MultiSelectDropdown
                label="Regions"
                placeholder="Select regions"
                options={regionOptions}
                selected={selectedRegions}
                onChange={setSelectedRegions}
              />

              <div className="vx-bar-submit">
                <button
                  type="submit"
                  className="vx-btn vx-btn-orange"
                  disabled={submittingCreator}
                >
                  {submittingCreator ? "Saving..." : "Save Creator"}
                </button>
              </div>
            </form>

            <div className="vx-bar-subrow">
              <div className="vx-subrow-left">
                <label className="vx-check-inline">
                  <input
                    type="checkbox"
                    checked={forceRefresh}
                    onChange={(e) => setForceRefresh(e.target.checked)}
                  />
                  <span>Force fresh Apify scrape</span>
                </label>

                <button
                  type="button"
                  className="vx-btn vx-btn-ghost vx-btn-sm"
                  disabled={refreshingStale}
                  onClick={handleRefreshStale}
                >
                  {refreshingStale ? "Refreshing..." : "Refresh >30d Counts"}
                </button>
              </div>

              <span className="vx-count-pill">
                {creatorsPageSearch.trim()
                  ? `${visibleCreatorsOnCreatorsPage.length} of ${creators.length} creators`
                  : `${creators.length} creators`}
              </span>
            </div>

            <div className="vx-table-toolbar">
              <input
                type="text"
                className="vx-input vx-grow"
                placeholder="Search by name, @handle, Instagram or YouTube link..."
                value={creatorsPageSearch}
                onChange={(e) => setCreatorsPageSearch(e.target.value)}
              />
              {creatorsPageSearch.trim() && (
                <button
                  type="button"
                  className="vx-btn vx-btn-ghost vx-btn-sm"
                  onClick={() => setCreatorsPageSearch("")}
                >
                  Clear
                </button>
              )}
            </div>

            <div className="vx-sheet-wrap">
              <table className="vx-sheet-table">
                <thead>
                  <tr>
                    <th className="col-idx">#</th>
                    <th>Creator</th>
                    <th>Followers</th>
                    <th>Tiers</th>
                    <th>Categories</th>
                    <th>Languages</th>
                    <th>Regions</th>
                    <th>Contact</th>
                    <th className="col-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingCreators ? (
                    <tr>
                      <td colSpan={9} className="vx-td-empty">
                        Loading...
                      </td>
                    </tr>
                  ) : visibleCreatorsOnCreatorsPage.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="vx-td-empty">
                        {creatorsPageSearch.trim()
                          ? "No creators match your search"
                          : "No creators in roster yet"}
                      </td>
                    </tr>
                  ) : (
                    visibleCreatorsOnCreatorsPage.map((c, idx) => {
                      const tiers = getCreatorTiers(c);
                      const contactStr = formatContactDisplay(c);
                      return (
                        <tr key={c._id}>
                          <td className="col-idx">{idx + 1}</td>
                          <td>
                            <div className="vx-cell-creator">
                              {c.profilePicUrl ? (
                                <img
                                  src={c.profilePicUrl}
                                  alt={c.username}
                                  className="vx-mini-avatar"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <span className="vx-mini-avatar vx-avatar-init">
                                  {(c.username || "?")[0].toUpperCase()}
                                </span>
                              )}
                              <div className="vx-creator-text">
                                <a
                                  href={c.profileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="vx-creator-title"
                                >
                                  {c.fullName || c.username}
                                </a>
                                <span className="vx-creator-sub">
                                  @{c.username}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="col-bold">
                            {formatCompactFollowers(c.followersCount)}
                          </td>
                          <td>
                            <div className="vx-cell-tags">
                              {tiers.map((t) => (
                                <span key={t} className="vx-pill-moss">
                                  {t}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td>{(c.categories || []).join(", ") || "—"}</td>
                          <td>{(c.languages || []).join(", ") || "—"}</td>
                          <td>{(c.regions || []).join(", ") || "—"}</td>
                          <td>{contactStr || "—"}</td>
                          <td className="col-right">
                            <div className="vx-row-actions">
                              <button
                                type="button"
                                className="vx-action-link"
                                onClick={() => openEditModal(c)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="vx-action-link is-danger"
                                onClick={() => handleDeleteCreator(c)}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activePage === "search" && (
          <section className="vx-page">
            <div className="vx-page-head">
              <h2>Search & Sheets</h2>
            </div>

            <div className="vx-search-filters">
              <input
                type="text"
                className="vx-input"
                placeholder="Search name, @handle, link, niche, language, region..."
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
              />

              <select
                className="vx-select"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
              >
                <option value="all">All Categories</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                className="vx-select"
                value={filterLanguage}
                onChange={(e) => setFilterLanguage(e.target.value)}
              >
                <option value="all">All Languages</option>
                {languageOptions.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>

              <select
                className="vx-select"
                value={filterTier}
                onChange={(e) => setFilterTier(e.target.value)}
              >
                <option value="all">All Tiers</option>
                {tierOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                className="vx-select"
                value={filterRegion}
                onChange={(e) => setFilterRegion(e.target.value)}
              >
                <option value="all">All Regions</option>
                {regionOptions.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>

            <div className="vx-export-bar">
              <div className="vx-col-options">
                <span className="vx-col-title">Sheet Columns:</span>
                <label className="vx-check-inline">
                  <input
                    type="checkbox"
                    checked={includeCategoryCol}
                    onChange={(e) => setIncludeCategoryCol(e.target.checked)}
                  />
                  <span>
                    Category
                    {filterCategory !== "all" ? ` (${filterCategory})` : ""}
                  </span>
                </label>

                <label className="vx-check-inline">
                  <input
                    type="checkbox"
                    checked={includeLanguageCol}
                    onChange={(e) => setIncludeLanguageCol(e.target.checked)}
                  />
                  <span>Language</span>
                </label>

                <label className="vx-check-inline">
                  <input
                    type="checkbox"
                    checked={includeRegionCol}
                    onChange={(e) => setIncludeRegionCol(e.target.checked)}
                  />
                  <span>Region</span>
                </label>

                <label className="vx-check-inline">
                  <input
                    type="checkbox"
                    checked={includeContactCol}
                    onChange={(e) => setIncludeContactCol(e.target.checked)}
                  />
                  <span>Contact</span>
                </label>
              </div>

              <div className="vx-export-btns">
                <button
                  type="button"
                  className="vx-btn vx-btn-moss"
                  onClick={handleDownloadCSV}
                >
                  CSV ({creatorsForSheet.length})
                </button>
                <button
                  type="button"
                  className="vx-btn vx-btn-orange"
                  onClick={handleSendToGoogleSheets}
                >
                  Send to Google Sheets ({creatorsForSheet.length})
                </button>
              </div>
            </div>

            <div className="vx-group-bar">
              <span className="vx-col-title">Group Table By:</span>
              {[
                { id: "none", label: "All Rows" },
                { id: "tier", label: "Tier" },
                { id: "category", label: "Category" },
                { id: "language", label: "Language" },
                { id: "region", label: "Region" },
              ].map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={`vx-group-pill ${
                    groupBy === g.id ? "is-active" : ""
                  }`}
                  onClick={() => setGroupBy(g.id)}
                >
                  {g.label}
                </button>
              ))}
            </div>

            {loadingCreators ? (
              <div className="vx-sheet-wrap">
                <table className="vx-sheet-table">
                  <tbody>
                    <tr>
                      <td className="vx-td-empty">Searching...</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : creators.length === 0 ? (
              <div className="vx-sheet-wrap">
                <table className="vx-sheet-table">
                  <tbody>
                    <tr>
                      <td className="vx-td-empty">No matching creators</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              groupedTableSections.map((section) => (
                <div key={section.title} className="vx-table-block">
                  {groupBy !== "none" && (
                    <div className="vx-subtable-heading">
                      <span>{section.title}</span>
                      <span className="vx-count-pill">
                        {section.items.length}
                      </span>
                    </div>
                  )}

                  <div className="vx-sheet-wrap">
                    <table className="vx-sheet-table">
                      <thead>
                        <tr>
                          <th className="col-check">
                            <input
                              type="checkbox"
                              checked={allVisibleSelected}
                              onChange={toggleSelectAllRows}
                              aria-label="Select all creators"
                            />
                          </th>
                          <th>Creator Name</th>
                          <th>Instagram URL</th>
                          <th>Followers</th>
                          <th>Tiers</th>
                          {includeCategoryCol && <th>Categories</th>}
                          {includeLanguageCol && <th>Languages</th>}
                          {includeRegionCol && <th>Regions</th>}
                          {includeContactCol && <th>Contact</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {section.items.map((c) => {
                          const checked = selectedCreatorIds.includes(c._id);
                          const catCell =
                            filterCategory !== "all"
                              ? (c.categories || []).find(
                                  (cat) =>
                                    cat.toLowerCase() ===
                                    filterCategory.toLowerCase()
                                ) || filterCategory
                              : (c.categories || []).join(", ");

                          return (
                            <tr
                              key={`${section.title}-${c._id}`}
                              className={checked ? "is-row-selected" : ""}
                            >
                              <td className="col-check">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleRowCheckbox(c._id)}
                                  aria-label={`Select ${c.username}`}
                                />
                              </td>
                              <td className="col-bold">
                                {c.fullName || c.username}
                              </td>
                              <td>
                                <a
                                  href={c.profileUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="vx-table-link"
                                >
                                  {c.profileUrl ||
                                    `https://www.instagram.com/${c.username}/`}
                                </a>
                              </td>
                              <td className="col-bold">
                                {formatCompactFollowers(c.followersCount)}
                              </td>
                              <td>
                                <div className="vx-cell-tags">
                                  {getCreatorTiers(c).map((t) => (
                                    <span key={t} className="vx-pill-moss">
                                      {t}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              {includeCategoryCol && <td>{catCell || "—"}</td>}
                              {includeLanguageCol && (
                                <td>{(c.languages || []).join(", ") || "—"}</td>
                              )}
                              {includeRegionCol && (
                                <td>{(c.regions || []).join(", ") || "—"}</td>
                              )}
                              {includeContactCol && (
                                <td>{formatContactDisplay(c) || "—"}</td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
          </section>
        )}
      </main>

      {confirmModal && (
        <div
          className="vx-modal-bg vx-no-print"
          onClick={() => !confirmBusy && setConfirmModal(null)}
        >
          <div className="vx-modal" onClick={(e) => e.stopPropagation()}>
            <div className="vx-modal-head">
              <h3>{confirmModal.title}</h3>
              <button
                type="button"
                className="vx-banner-x"
                disabled={confirmBusy}
                onClick={() => setConfirmModal(null)}
              >
                ×
              </button>
            </div>
            <p className="vx-confirm-msg">{confirmModal.message}</p>
            <div className="vx-modal-foot">
              <button
                type="button"
                className="vx-btn vx-btn-ghost"
                disabled={confirmBusy}
                onClick={() => setConfirmModal(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="vx-btn vx-btn-orange"
                disabled={confirmBusy}
                onClick={executeConfirmedAction}
              >
                {confirmBusy ? "Deleting..." : confirmModal.confirmLabel || "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}

      {editingCreator && (
        <div
          className="vx-modal-bg vx-no-print"
          onClick={() => setEditingCreator(null)}
        >
          <div className="vx-modal" onClick={(e) => e.stopPropagation()}>
            <div className="vx-modal-head">
              <h3>Edit Creator</h3>
              <button
                type="button"
                className="vx-banner-x"
                onClick={() => setEditingCreator(null)}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="vx-modal-form">
              <div className="vx-field">
                <label className="vx-label">Username (@handle)</label>
                <input
                  type="text"
                  className="vx-input"
                  value={editUsername}
                  onChange={(e) => handleEditUsernameChange(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Profile Link</label>
                <input
                  type="text"
                  className="vx-input"
                  placeholder="https://www.instagram.com/username/ or YouTube URL"
                  value={editProfileUrl}
                  onChange={(e) => setEditProfileUrl(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Email</label>
                <input
                  type="email"
                  className="vx-input"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                />
              </div>

              <div className="vx-field">
                <label className="vx-label">Phone</label>
                <input
                  type="tel"
                  className="vx-input"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                />
              </div>

              <MultiSelectDropdown
                label="Categories"
                placeholder="Select categories"
                options={categoryOptions}
                selected={editCategories}
                onChange={setEditCategories}
                allowCreate={isAdmin}
                onCreateOption={addCategoryToDb}
              />

              <MultiSelectDropdown
                label="Languages"
                placeholder="Select languages"
                options={languageOptions}
                selected={editLanguages}
                onChange={setEditLanguages}
              />

              <MultiSelectDropdown
                label="Tiers"
                placeholder="Select tiers"
                options={tierOptions}
                selected={editTiers}
                onChange={setEditTiers}
              />

              <MultiSelectDropdown
                label="Regions"
                placeholder="Select regions"
                options={regionOptions}
                selected={editRegions}
                onChange={setEditRegions}
              />

              <div className="vx-modal-foot">
                <button
                  type="button"
                  className="vx-btn vx-btn-ghost"
                  onClick={() => setEditingCreator(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="vx-btn vx-btn-orange"
                  disabled={savingEdit}
                >
                  {savingEdit ? "Saving..." : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}