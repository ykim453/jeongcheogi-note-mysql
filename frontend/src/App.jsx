import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EXAMPLES, isGraded } from "./lib/catalog.js";
import {
  applyCloudSnapshot,
  emptyNotebook,
  mergeNotebooks,
  notebookSnapshot,
  sameValue,
} from "./lib/accountSync.js";
import { parseCaptureHash } from "./lib/capture.js";
import { recordStudyActivity, studyDayDelay, studyDayKey, studyEntries } from "./lib/studyHistory.js";
import { aiApi, authApi, notebookApi, visitApi } from "./lib/api.js";
import { GUEST_STORAGE_KEY, localDocument, storedDocument, uploadServerDocument } from "./lib/documents.js";
import { Header } from "./components/Header.jsx";
import { Hero } from "./components/Hero.jsx";
import { QuestionWorkspace } from "./components/QuestionWorkspace.jsx";
import { ReviewView } from "./components/ReviewView.jsx";
import { LibraryView } from "./components/LibraryView.jsx";
import { StudyHistoryDialog } from "./components/StudyHistoryDialog.jsx";
import { AccountDialog } from "./components/AccountDialog.jsx";
import { ImportDialog } from "./components/ImportDialog.jsx";
import { SourceDialog } from "./components/SourceDialog.jsx";
import { CbtPasteDialog } from "./components/CbtPasteDialog.jsx";
import { RecordDialog } from "./components/RecordDialog.jsx";
import { DeleteDialog } from "./components/DeleteDialog.jsx";
import { ResetDialog } from "./components/ResetDialog.jsx";
import { VisitInsights } from "./components/VisitInsights.jsx";

const VISIT_KEY = "study-visit-v1";
const UUID_RE = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const EMPTY_QUESTION = {id:"workspace:empty",exam:"",title:"복습",number:0,subject:0,stem:"",options:[],empty:true};
const EMPTY_SESSION = {ids:[],label:"복습",review:false,index:0,selected:null,result:null,correct:0,completed:false};


function readStoredNotebook(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null");
    if (raw?.bank && raw?.records) return notebookSnapshot(raw);
  } catch {
    // Corrupted storage falls back to empty
  }
  return emptyNotebook();
}

function initialViewFromHash() {
  const hash = window.location.hash.slice(1);
  return ["practice", "review", "library"].includes(hash) ? hash : "practice";
}

export default function App() {
  const isInsightsMode = useMemo(
    () => new URLSearchParams(window.location.search).get("insights") === "1",
    []
  );

  if (isInsightsMode) {
    return <VisitInsights />;
  }

  return <StudyApp />;
}

function StudyApp() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [storageIssue, setStorageIssue] = useState(false);
  const [cloudStatus, setCloudStatus] = useState("로그인 연결을 확인하고 있어요.");

  const storageKey = user ? `${GUEST_STORAGE_KEY}:user:${user.id}` : GUEST_STORAGE_KEY;
  const storageKeyRef = useRef(storageKey);
  storageKeyRef.current = storageKey;

  const userRef = useRef(user);
  userRef.current = user;

  const [data, setData] = useState(() => readStoredNotebook(GUEST_STORAGE_KEY));
  const dataRef = useRef(data);
  dataRef.current = data;

  const cloudMetaRef = useRef({ base: emptyNotebook(), revision: 0, generation: null });
  const syncTimerRef = useRef(null);
  const syncJobRef = useRef(null);
  const syncAgainRef = useRef(false);
  const accountGenRef = useRef(0);

  const [view, setView] = useState(initialViewFromHash);
  const [session, setSession] = useState(null);
  useEffect(() => {
    if (!authReady || view !== "practice" || session) return;
    const ids = Object.values(data.bank).filter(q => !data.records[q.id]?.removedAt).map(q => q.id);
    if (ids.length) setSession({ids,label:"복습 문제",review:true,index:0,selected:null,result:null,correct:0,completed:false});
  }, [authReady, view, session, data.bank, data.records]);
  const [reviewFilter, setReviewFilter] = useState("pending");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [captureBanner, setCaptureBanner] = useState(null);
  const [notice, setNotice] = useState("");
  const [todayTick, setTodayTick] = useState(() => studyDayKey());

  const [aiStatus, setAiStatus] = useState({ enabled: null, provider: "gemini", label: "Gemini" });
  const [chats, setChats] = useState({});
  const [memoDrafts, setMemoDrafts] = useState({});

  // Dialog states
  const [historyOpen, setHistoryOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [sourceModal, setSourceModal] = useState(null);
  const [cbtPasteOpen, setCbtPasteOpen] = useState(false);
  const [recordDialog, setRecordDialog] = useState({ open: false, exam: "" });
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [recentDeletion, setRecentDeletion] = useState(null);
  const [resetOpen, setResetOpen] = useState(false);

  // Visit preference state
  const privacyBlocked =
    typeof navigator !== "undefined" &&
    (navigator.globalPrivacyControl === true || navigator.doNotTrack === "1");
  const [visitAllowed, setVisitAllowed] = useState(() => {
    if (privacyBlocked) return false;
    try {
      return localStorage.getItem(VISIT_KEY) !== "off";
    } catch {
      return false;
    }
  });

  const findQuestion = useCallback(
    (id) => {
      if (!id) return null;
      return Object.hasOwn(dataRef.current.bank, id)
        ? dataRef.current.bank[id]
        : EXAMPLES.find((q) => q.id === id) || null;
    },
    []
  );

  const saveSyncMeta = useCallback((key) => {
    try {
      localStorage.setItem(`${key}:cloud`, JSON.stringify(cloudMetaRef.current));
    } catch {
      // Non-fatal
    }
  }, []);

  const persistNotebook = useCallback(
    (nextData, triggerSync = true) => {
      const normalized = notebookSnapshot(nextData);
      dataRef.current = normalized;
      setData(normalized);
      try {
        localStorage.setItem(storageKeyRef.current, JSON.stringify(normalized));
        setStorageIssue(false);
        if (triggerSync && userRef.current) {
          scheduleSyncRef.current?.();
        }
        return true;
      } catch {
        setStorageIssue(true);
        return false;
      }
    },
    []
  );

  const syncNotebook = useCallback(async () => {
    clearTimeout(syncTimerRef.current);
    const activeUser = userRef.current;
    if (!activeUser) return;
    if (syncJobRef.current) {
      syncAgainRef.current = true;
      return syncJobRef.current;
    }
    const gen = accountGenRef.current;
    const ownerId = activeUser.id;
    const key = `${GUEST_STORAGE_KEY}:user:${ownerId}`;
    const stillCurrent = () => gen === accountGenRef.current && userRef.current?.id === ownerId;

    const run = async () => {
      setCloudStatus("동기화 중…");
      const fetched = await notebookApi.get();
      if (!fetched.ok || !fetched.data) throw new Error("sync_fetch_failed");
      if (!stillCurrent()) return;

      const row = fetched.data;
      let merged = applyCloudSnapshot(
        cloudMetaRef.current.base,
        dataRef.current,
        row,
        cloudMetaRef.current.generation
      );
      cloudMetaRef.current = {
        base: notebookSnapshot(row.payload),
        revision: row.revision,
        generation: row.generation,
      };
      persistNotebook(merged, false);
      saveSyncMeta(key);

      for (let attempt = 0; attempt < 5; attempt++) {
        const outgoing = notebookSnapshot(dataRef.current);
        if (sameValue(outgoing, cloudMetaRef.current.base)) break;

        const saved = await notebookApi.save(cloudMetaRef.current.revision, outgoing);
        if (!stillCurrent()) return;
        if (saved.status !== 200 && saved.status !== 409) throw new Error("sync_save_failed");
        const result = saved.data;
        const nextMerged = result.saved
          ? mergeNotebooks(outgoing, dataRef.current, result.payload)
          : applyCloudSnapshot(cloudMetaRef.current.base, dataRef.current, result, cloudMetaRef.current.generation);
        cloudMetaRef.current = {
          base: notebookSnapshot(result.payload),
          revision: result.revision,
          generation: result.generation,
        };
        persistNotebook(nextMerged, false);
        saveSyncMeta(key);
        if (sameValue(nextMerged, cloudMetaRef.current.base)) break;
        if (attempt === 4) throw new Error("conflict_retry");
      }
      if (stillCurrent()) {
        setCloudStatus("동기화 완료");
      }
    };

    syncJobRef.current = run()
      .catch((error) => {
        if (stillCurrent()) {
          setCloudStatus("동기화 대기 · 이 기기에 저장됨. 연결 후 다시 시도해 주세요.");
        }
        throw error;
      })
      .finally(() => {
        syncJobRef.current = null;
        if (syncAgainRef.current) {
          syncAgainRef.current = false;
          scheduleSyncRef.current?.();
        }
      });
    return syncJobRef.current;
  }, [persistNotebook, saveSyncMeta]);

  const scheduleSyncRef = useRef(null);
  scheduleSyncRef.current = () => {
    if (!userRef.current) return;
    setCloudStatus("저장 중…");
    clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      syncNotebook().catch(() => {});
    }, 600);
  };

  const switchAccount = useCallback(
    async (nextUser) => {
      if (userRef.current?.id === nextUser?.id) {
        setUser(nextUser);
        return;
      }
      accountGenRef.current++;
      clearTimeout(syncTimerRef.current);
      userRef.current = nextUser;
      setUser(nextUser);

      const nextKey = nextUser ? `${GUEST_STORAGE_KEY}:user:${nextUser.id}` : GUEST_STORAGE_KEY;
      storageKeyRef.current = nextKey;

      const local = readStoredNotebook(nextKey);
      dataRef.current = local;
      setData(local);

      let meta = { base: emptyNotebook(), revision: 0, generation: null };
      if (nextUser) {
        try {
          const parsed = JSON.parse(localStorage.getItem(`${nextKey}:cloud`) || "null");
          if (parsed) {
            meta = {
              base: notebookSnapshot(parsed.base),
              revision: parsed.revision || 0,
              generation: parsed.generation || null,
            };
          }
        } catch {
          // Rebuild sync metadata on next fetch
        }
      }
      cloudMetaRef.current = meta;
      setSession(null);
      setMemoDrafts({});
      setChats({});
      setRecentDeletion(null);
      setSubjectFilter("all");
      setReviewFilter("pending");
      setCloudStatus(nextUser ? "동기화 중…" : "로그인하지 않은 기록은 이 브라우저에만 저장돼요.");
      if (nextUser) {
        await syncNotebook().catch(() => {});
      }
    },
    [syncNotebook]
  );

  // Capture #capture=... from extension/bookmarklet
  const processCaptureHash = useCallback(() => {
    if (!window.location.hash.startsWith("#capture=")) return false;
    try {
      const question = parseCaptureHash(window.location.hash);
      if (!question) return false;
      const current = readStoredNotebook(storageKeyRef.current);
      const existing = current.bank[question.id];
      const priorRecord = current.records[question.id] || {};
      const next = {
        ...current,
        bank: { ...current.bank, [question.id]: { ...existing, ...question } },
        records: {
          ...current.records,
          [question.id]: { ...priorRecord, removedAt: null, review: "pending", updatedAt: Date.now() },
        },
      };
      if (!persistNotebook(next)) {
        throw new Error("브라우저 저장 공간이 부족해요. 아래 버튼으로 저장을 다시 시도해 주세요.");
      }
      window.history.replaceState(null, "", "#review");
      setView("review");
      setSubjectFilter("all");
      setReviewFilter("pending");
      setSession(null);
      setCaptureBanner({ question });
      return true;
    } catch (error) {
      setView("review");
      setSession(null);
      setCaptureBanner({ error: error.message, retryable: true });
      return true;
    }
  }, [persistNotebook]);

  // Bootstrap: auth + AI status + capture + visit tracking + midnight ticker
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await authApi.me();
        if (active && res.ok && res.data?.authenticated && res.data.user) {
          await switchAccount(res.data.user);
        } else if (active) {
          setCloudStatus("로그인하지 않은 기록은 이 브라우저에만 저장돼요.");
        }
      } catch {
        // Offline / local guest mode stays usable
      } finally {
        if (active) {
          setAuthReady(true);
          processCaptureHash();
        }
      }
    })();

    aiApi
      .status()
      .then((res) => {
        if (active && res.ok && res.data) {
          setAiStatus({
            enabled: res.data.enabled === true,
            provider: res.data.provider === "openai" ? "openai" : "gemini",
            label: res.data.label || "Gemini",
          });
        } else if (active) {
          setAiStatus({ enabled: false, provider: "gemini", label: "Gemini" });
        }
      })
      .catch(() => {
        if (active) setAiStatus({ enabled: false, provider: "gemini", label: "Gemini" });
      });

    return () => {
      active = false;
    };
  }, [switchAccount, processCaptureHash]);

  // Anonymous visit ping (respects DNT/GPC and opt-out toggle)
  useEffect(() => {
    if (!visitAllowed || privacyBlocked) return;
    const recordVisit = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const raw = localStorage.getItem(VISIT_KEY);
        if (raw === "off") return;
        const day = Math.floor((Date.now() + 9 * 3600000) / 86400000);
        let saved;
        try {
          saved = JSON.parse(raw);
        } catch {
          saved = null;
        }
        if (!UUID_RE.test(saved?.id || "") || !Number.isInteger(saved?.day) || day - saved.day >= 90 || saved.day > day) {
          saved = { id: crypto.randomUUID(), day, sent: false };
          localStorage.setItem(VISIT_KEY, JSON.stringify(saved));
        }
        if (saved.sent && saved.day === day) return;
        const res = await visitApi.record("note", saved.id);
        if (res.ok && JSON.parse(localStorage.getItem(VISIT_KEY) || "null")?.id === saved.id) {
          localStorage.setItem(VISIT_KEY, JSON.stringify({ id: saved.id, day, sent: true }));
        }
      } catch {
        // Never disrupt study
      }
    };
    recordVisit();
    window.addEventListener("online", recordVisit);
    document.addEventListener("visibilitychange", recordVisit);
    return () => {
      window.removeEventListener("online", recordVisit);
      document.removeEventListener("visibilitychange", recordVisit);
    };
  }, [visitAllowed, privacyBlocked]);

  // Midnight KST refresh & multi-tab sync listeners
  useEffect(() => {
    let timer;
    const scheduleTick = () => {
      setTodayTick(studyDayKey());
      timer = setTimeout(scheduleTick, studyDayDelay() + 50);
    };
    timer = setTimeout(scheduleTick, studyDayDelay() + 50);

    const onOnline = () => syncNotebook().catch(() => {});
    const onVisibility = () => {
      if (!document.hidden) {
        setTodayTick(studyDayKey());
        syncNotebook().catch(() => {});
      }
    };
    const onHashChange = () => {
      if (window.location.hash.startsWith("#capture=")) {
        processCaptureHash();
      } else {
        const next = initialViewFromHash();
        setView(next);
        setSession(null);
      }
    };
    const onStorage = (event) => {
      if (event.key === storageKeyRef.current) {
        const latest = readStoredNotebook(storageKeyRef.current);
        dataRef.current = latest;
        setData(latest);
        if (userRef.current) scheduleSyncRef.current?.();
      }
    };

    const interval = setInterval(() => {
      if (userRef.current && !document.hidden) syncNotebook().catch(() => {});
    }, 60_000);

    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onOnline);
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onOnline);
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [syncNotebook, processCaptureHash]);

  // Auto-expire undo delete toast
  useEffect(() => {
    if (!recentDeletion) return;
    const remaining = recentDeletion.expiresAt - Date.now();
    if (remaining <= 0) {
      setRecentDeletion(null);
      return;
    }
    const timer = setTimeout(() => setRecentDeletion(null), remaining);
    return () => clearTimeout(timer);
  }, [recentDeletion]);

  const navigate = useCallback((next, updateHistory = true) => {
    setView(next);
    setCaptureBanner(null);
    const ids = Object.values(dataRef.current.bank)
      .filter((q) => isGraded(q) && !dataRef.current.records[q.id]?.removedAt)
      .map((q) => q.id);
    setSession(
      next === "practice" && ids.length
        ? { ids, label: "저장한 문제", review: false, index: 0, selected: null, result: null, correct: 0, completed: false }
        : null
    );
    if (updateHistory && window.location.hash !== `#${next}`) {
      window.history.pushState(null, "", `#${next}`);
    }
  }, []);

  function startSession(ids, label, review = false, index = 0) {
    if (!ids.length) return;
    setCaptureBanner(null);
    setSession({ ids, label, review, index, selected: null, result: null, correct: 0, completed: false });
  }

  function updateRecord(id, change, activity = null) {
    const now = Date.now();
    const current = dataRef.current;
    const nextRecords = {
      ...current.records,
      [id]: { ...(current.records[id] || {}), removedAt: null, ...change, updatedAt: now },
    };
    const nextHistory = activity
      ? recordStudyActivity(current.studyHistory, findQuestion(id), activity, now)
      : current.studyHistory;
    const saved = persistNotebook({ ...current, records: nextRecords, studyHistory: nextHistory });
    if (!saved) setNotice("브라우저에 저장하지 못했습니다. 현재 창에서만 기록을 볼 수 있어요.");
    return saved;
  }

  function handleCheckAnswer(question) {
    const correct = session.selected === question.answer;
    const rec = dataRef.current.records[question.id] || {};
    setSession((prev) => ({
      ...prev,
      correct: correct ? prev.correct + 1 : prev.correct,
      result: correct ? "correct" : "wrong",
    }));
    updateRecord(
      question.id,
      { answered: true, review: correct ? (rec.review ? "done" : undefined) : "pending" },
      { answered: true, reviewed: rec.review === "pending" || rec.review === "done", correct }
    );
  }

  function handleNextQuestion() {
    if (!session) return;
    let next = session.index + 1;
    while (next < session.ids.length && (!findQuestion(session.ids[next]) || dataRef.current.records[session.ids[next]]?.removedAt)) {
      next++;
    }
    if (next >= session.ids.length) {
      if (session.review) {
        navigate("review");
        setNotice("선택한 목록의 마지막 문제까지 확인했어요.");
        return;
      }
      setSession((prev) => ({ ...prev, completed: true }));
    } else {
      setSession((prev) => ({ ...prev, index: next, selected: null, result: null }));
    }
  }

  function handleConfirmDelete() {
    const id = pendingDeleteId;
    if (!id) return;
    const now = Date.now();
    const current = dataRef.current;
    const prevRec = current.records[id] || {};
    const next = {
      ...current,
      records: { ...current.records, [id]: { ...prevRec, removedAt: now, updatedAt: now } },
    };
    if (!persistNotebook(next)) {
      setDeleteError("삭제를 저장하지 못했어요. 다시 시도해 주세요.");
      return;
    }
    setPendingDeleteId(null);
    setDeleteError("");
    setRecentDeletion({ id, removedAt: now, expiresAt: Date.now() + 5000 });
    navigate("review");
  }

  function handleUndoDelete() {
    if (!recentDeletion) return;
    const { id, removedAt } = recentDeletion;
    const current = dataRef.current;
    const rec = current.records[id];
    if (!rec || rec.removedAt !== removedAt) {
      setRecentDeletion(null);
      return;
    }
    const restoredReview = rec.review || "pending";
    const next = {
      ...current,
      records: { ...current.records, [id]: { ...rec, removedAt: null, review: restoredReview, updatedAt: Date.now() } },
    };
    if (!persistNotebook(next)) {
      setNotice("복원 내용을 저장하지 못했어요. 다시 시도해 주세요.");
      return;
    }
    setRecentDeletion(null);
    setSubjectFilter("all");
    setReviewFilter(restoredReview);
    navigate("review");
    setNotice("문제와 메모, 풀이 기록을 복원했어요.");
  }

  async function handleLogin(username, password) {
    const res = await authApi.login(username, password);
    if (!res.ok) throw new Error(res.data?.error || "아이디 또는 비밀번호를 확인해 주세요.");
    await switchAccount(res.data.user);
  }

  async function handleRegister(username, password) {
    const res = await authApi.register(username, password);
    if (!res.ok) throw new Error(res.data?.error || "회원가입을 완료하지 못했어요.");
    await switchAccount(res.data.user);
  }

  async function handleLogout() {
    try {
      await syncNotebook();
    } catch {
      throw new Error("아직 동기화하지 못한 기록이 있어 로그아웃을 멈췄어요. 연결 후 다시 시도해 주세요.");
    }
    const res = await authApi.logout();
    if (!res.ok) throw new Error("로그아웃을 완료하지 못했어요.");
    await switchAccount(null);
  }

  async function handleImportGuest() {
    if (!userRef.current) return;
    const guest = readStoredNotebook(GUEST_STORAGE_KEY);
    const docIds = [...new Set(Object.values(guest.bank).map((q) => q.documentId).filter(Boolean))];
    for (const id of docIds) {
      const file = await localDocument(id, undefined, GUEST_STORAGE_KEY);
      if (file?.blob) await uploadServerDocument(id, file);
    }
    const merged = mergeNotebooks(emptyNotebook(), dataRef.current, guest);
    if (!persistNotebook(merged)) throw new Error("저장 공간이 부족해요.");
    await syncNotebook();
  }

  async function handleResetNotebook() {
    const key = storageKeyRef.current;
    const current = dataRef.current;
    if (
      Object.keys(current.bank).length ||
      Object.keys(current.records).length ||
      Object.keys(current.studyHistory || {}).length
    ) {
      localStorage.setItem(`${key}:reset-backup`, JSON.stringify(current));
    }
    if (userRef.current) {
      if (syncJobRef.current) await syncJobRef.current.catch(() => {});
      clearTimeout(syncTimerRef.current);
      const res = await notebookApi.reset();
      if (!res.ok) throw new Error(res.data?.error || "계정의 기록을 초기화하지 못했어요.");
      cloudMetaRef.current = {
        base: notebookSnapshot(res.data.payload),
        revision: res.data.revision,
        generation: res.data.generation,
      };
      saveSyncMeta(key);
      setCloudStatus("동기화 완료");
    }
    persistNotebook(emptyNotebook(), false);
    setSession(null);
    setRecentDeletion(null);
    setMemoDrafts({});
    setChats({});
    setSubjectFilter("all");
    setReviewFilter("pending");
    navigate("review");
  }

  async function handleRestoreNotebook() {
    const backup = JSON.parse(localStorage.getItem(`${storageKeyRef.current}:reset-backup`) || "null");
    if (!backup?.bank || !backup?.records) throw new Error("복원할 기록이 없어요.");
    const current = dataRef.current;
    const mergedHistory = { ...(backup.studyHistory || {}) };
    for (const [day, kinds] of Object.entries(current.studyHistory || {})) {
      mergedHistory[day] = { ...(mergedHistory[day] || {}) };
      for (const [kind, entries] of Object.entries(kinds)) {
        mergedHistory[day][kind] = { ...(mergedHistory[day][kind] || {}), ...entries };
      }
    }
    const restored = {
      bank: { ...backup.bank, ...current.bank },
      records: { ...backup.records, ...current.records },
      studyHistory: mergedHistory,
    };
    if (!persistNotebook(restored)) throw new Error("복원 내용을 저장하지 못했어요.");
    if (userRef.current) await syncNotebook();
    navigate("review");
  }

  async function handleSaveImportedBank(bank, fileRecord) {
    if (fileRecord?.blob) {
      await storedDocument(fileRecord.id, { blob: fileRecord.blob, name: fileRecord.name }, {
        ownerKey: storageKeyRef.current,
        isLoggedIn: !!userRef.current,
        fallbackName: fileRecord.name,
      });
    }
    const current = dataRef.current;
    const nextBank = { ...current.bank };
    const nextRecords = { ...current.records };
    const now = Date.now();
    for (const q of bank) {
      nextBank[q.id] = q;
      nextRecords[q.id] = { ...(nextRecords[q.id] || {}), review: "pending", removedAt: null, updatedAt: now };
    }
    if (!persistNotebook({ ...current, bank: nextBank, records: nextRecords })) {
      throw new Error("저장 공간이 부족해요. 공간을 확보한 뒤 다시 저장해 주세요.");
    }
    setView("practice");
    window.history.pushState(null, "", "#practice");
    startSession(bank.map((q) => q.id), bank[0].title, false, 0);
    setNotice(`${bank.length}문제를 저장했어요. 오답노트의 복습 대기에서도 다시 풀 수 있어요.`);
  }

  async function handleViewUpload(question) {
    try {
      const file = await storedDocument(question.documentId, undefined, {
        ownerKey: storageKeyRef.current,
        isLoggedIn: !!userRef.current,
        fallbackName: question.documentName || "첨부 원본",
      });
      if (!file?.blob) throw new Error("이 브라우저에 원본이 없어요. 같은 파일을 다시 가져와 주세요.");
      setSourceModal({ file, page: question.sourcePage || 1 });
    } catch (error) {
      setSourceModal({ error: error.message });
    }
  }

  function handleSaveCbtPaste(question, fields) {
    const now = Date.now();
    const current = dataRef.current;
    const existing = current.bank[question.id];
    const item = { ...existing, ...question, ...fields, updatedAt: now };
    const prior = current.records[question.id] || {};
    const record = { ...prior, review: prior.review || "pending", removedAt: null, updatedAt: now };
    if (!persistNotebook({ ...current, bank: { ...current.bank, [item.id]: item }, records: { ...current.records, [item.id]: record } })) {
      throw new Error("저장 공간을 사용할 수 없어요.");
    }
    setSubjectFilter("all");
    setReviewFilter(record.review);
    setView("review");
    if (window.location.hash !== "#review") window.history.pushState(null, "", "#review");
    startSession([item.id], "오답 복습", true, 0);
    setNotice(isGraded(item) ? "앱에서 풀 수 있는 문항을 열었어요." : "CBT 원문을 열어 복습할 수 있어요.");
  }

  function handleSaveManualRecord({ exam, number, subject, stem, options, answer, memo }) {
    const id = `${exam.id}:${number}`;
    const current = dataRef.current;
    const prior = findQuestion(id);
    const item = {
      ...prior,
      id,
      exam: exam.id,
      title: exam.title,
      kind: exam.kind,
      number,
      subject,
      stem: stem || prior?.stem || "",
      options: options || prior?.options,
      answer: answer || prior?.answer,
      explanation: options ? undefined : prior?.explanation,
      updatedAt: Date.now(),
    };
    const priorRec = current.records[id] || {};
    const next = {
      ...current,
      bank: { ...current.bank, [id]: item },
      records: {
        ...current.records,
        [id]: { ...priorRec, memo: memo || priorRec.memo, review: "pending", removedAt: null, updatedAt: Date.now() },
      },
    };
    const saved = persistNotebook(next);
    setSubjectFilter("all");
    setReviewFilter("pending");
    navigate("review");
    setNotice(saved ? "기출 오답을 저장했어요." : "브라우저 저장 공간을 사용할 수 없어 현재 창에만 추가했어요.");
  }

  const pendingCount = useMemo(
    () => Object.values(data.records || {}).filter((r) => !r.removedAt && r.review === "pending").length,
    [data.records]
  );

  const todayReviewCount = useMemo(
    () => studyEntries(data.studyHistory, todayTick, "reviewed").length,
    [data.studyHistory, todayTick]
  );

  const activeQuestion = session && !session.completed ? findQuestion(session.ids[session.index]) : (!session && view === "practice" ? EMPTY_QUESTION : null);
  const hasResetBackup = (() => {
    try {
      return !!localStorage.getItem(`${storageKey}:reset-backup`);
    } catch {
      return false;
    }
  })();

  const footerText = storageIssue
    ? "브라우저에 저장하지 못했습니다. 현재 창에서만 기록을 볼 수 있어요."
    : user
      ? "내 계정의 학습 기록과 메모를 동기화합니다."
      : "학습 기록과 메모는 이 브라우저에 저장됩니다. 로그인하면 다른 기기에서도 이어서 공부할 수 있어요.";

  return (
    <>
      <Header
        view={view}
        pendingCount={pendingCount}
        user={user}
        onNavigate={(next) => navigate(next)}
        onOpenAccount={() => setAccountOpen(true)}
      />

      <main className="app-main" id="main">
        <Hero
          view={view}
          todayReviewCount={todayReviewCount}
          onOpenHistory={() => setHistoryOpen(true)}
        />

        {recentDeletion && (
          <section className="delete-toast row" role="status">
            <p>문제를 삭제했어요.</p>
            <button type="button" className="btn" onClick={handleUndoDelete}>
              삭제 취소
            </button>
          </section>
        )}

        <div>
          {session?.completed ? (
            <section className="card empty">
              <h2>{session.review ? "복습 완료" : "풀이 완료"}</h2>
              <p className="dim">
                {session.ids.map(findQuestion).filter(isGraded).length
                  ? `${session.ids.map(findQuestion).filter(isGraded).length}문제 중 ${session.correct}문제를 맞혔어요.`
                  : `${session.ids.length}문제의 복습을 마쳤어요.`}
              </p>
              <div className="row" style={{ justifyContent: "center" }}>
                <button type="button" className="btn primary" onClick={() => navigate("review")}>
                  오답노트 보기
                </button>
                <button type="button" className="btn" onClick={() => navigate("library")}>
                  기출 자료 보기
                </button>
              </div>
            </section>
          ) : activeQuestion ? (
            <QuestionWorkspace
              session={session || EMPTY_SESSION}
              question={activeQuestion}
              record={data.records[activeQuestion.id] || {}}
              canDelete={
                !activeQuestion.empty && !data.records[activeQuestion.id]?.removedAt &&
                !!(data.bank[activeQuestion.id] || data.records[activeQuestion.id])
              }
              storageIssue={storageIssue}
              aiStatus={aiStatus}
              chats={chats}
              setChats={setChats}
              memoDrafts={memoDrafts}
              setMemoDrafts={setMemoDrafts}
              onSelectChoice={(val) => setSession((prev) => ({ ...prev, selected: val }))}
              onCheckAnswer={handleCheckAnswer}
              onNextQuestion={handleNextQuestion}
              onMarkStatus={(id, status) => {
                updateRecord(id, { review: status });
                handleNextQuestion();
              }}
              onSaveMemo={(id, memo) => updateRecord(id, { memo })}
              onDeleteQuestion={(id) => {
                setDeleteError("");
                setPendingDeleteId(id);
              }}
              onBackToReview={() => navigate("review")}
              onViewUpload={handleViewUpload}
            />
          ) : view === "review" ? (
            <ReviewView
              data={data}
              findQuestion={findQuestion}
              reviewFilter={reviewFilter}
              setReviewFilter={setReviewFilter}
              subjectFilter={subjectFilter}
              setSubjectFilter={setSubjectFilter}
              captureBanner={captureBanner}
              onRetryCapture={processCaptureHash}
              onStartReview={(ids, idx) => startSession(ids, "오답 복습", true, idx)}
              onDeleteQuestion={(id) => {
                setDeleteError("");
                setPendingDeleteId(id);
              }}
              onGoLibrary={() => navigate("library")}
            />
          ) : view === "practice" ? (
            <section className="card empty">
              <h2>아직 저장한 문제가 없어요</h2>
              <p className="dim">기출 자료에서 문제를 저장하거나 사진·PDF를 가져와 시작하세요.</p>
              <div className="row" style={{ justifyContent: "center" }}>
                <button type="button" className="btn primary" onClick={() => navigate("library")}>
                  기출 자료 보기
                </button>
              </div>
            </section>
          ) : (
            <LibraryView
              data={data}
              onOpenCbtPaste={() => setCbtPasteOpen(true)}
              onOpenImport={() => setImportOpen(true)}
              onOpenRecord={(exam) => setRecordDialog({ open: true, exam })}
              onStartSample={() => startSession(EXAMPLES.map((q) => q.id), "샘플 연습", false, 0)}
            />
          )}
        </div>

        <footer className="page-footer">
          <p className="foot">{footerText}</p>
          <button type="button" className="btn danger" onClick={() => setResetOpen(true)}>
            학습 기록 초기화
          </button>
        </footer>

        <details className="visit-preference">
          <summary>방문 통계 설정</summary>
          <p>
            방문자 수와 재방문율을 확인하기 위해 이 사이트에서 만든 무작위 브라우저 번호와 방문 날짜를 집계합니다. 최근 90일 기록만 사용하며, 학습 내용과 계정 정보는 통계에 포함되지 않아요.
          </p>
          <label>
            <input
              type="checkbox"
              disabled={privacyBlocked}
              checked={visitAllowed}
              onChange={(e) => {
                const checked = e.target.checked;
                setVisitAllowed(checked);
                try {
                  if (checked) localStorage.removeItem(VISIT_KEY);
                  else localStorage.setItem(VISIT_KEY, "off");
                } catch {
                  // Ignore storage errors
                }
              }}
            />{" "}
            이 브라우저의 방문 집계 허용
          </label>
          <a href="/?insights=1" rel="noreferrer">
            운영자 통계
          </a>
        </details>

        <p role="status" className="sr">{notice}</p>
      </main>

      <StudyHistoryDialog
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        studyHistory={data.studyHistory}
        findQuestion={findQuestion}
      />

      <AccountDialog
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        user={user}
        authReady={authReady}
        cloudStatus={cloudStatus}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onLogout={handleLogout}
        onRetrySync={() => syncNotebook().catch(() => {})}
        onImportGuest={handleImportGuest}
      />

      <ImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onSaveBank={handleSaveImportedBank}
        onPreviewOriginal={(file, page) => setSourceModal({ file, page })}
      />

      <SourceDialog source={sourceModal} onClose={() => setSourceModal(null)} />

      <CbtPasteDialog
        open={cbtPasteOpen}
        onClose={() => setCbtPasteOpen(false)}
        onSave={handleSaveCbtPaste}
      />

      <RecordDialog
        open={recordDialog.open}
        initialExam={recordDialog.exam}
        onClose={() => setRecordDialog({ open: false, exam: "" })}
        onSave={handleSaveManualRecord}
      />

      <DeleteDialog
        question={pendingDeleteId ? findQuestion(pendingDeleteId) : null}
        error={deleteError}
        onCancel={() => {
          setPendingDeleteId(null);
          setDeleteError("");
        }}
        onConfirm={handleConfirmDelete}
      />

      <ResetDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        isLoggedIn={!!user}
        hasBackup={hasResetBackup}
        onReset={handleResetNotebook}
        onRestore={handleRestoreNotebook}
      />
    </>
  );
}
