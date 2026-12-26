import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  getInitialLanguage,
  saveLanguage,
  translate,
  type Language,
} from "./i18n";

const API = "";
type AdminRoom = {
    id: number;
    name: string;
    qr_token: string;
    active: boolean;
  };
type Room = {id:number; name:string};
type Ticket = {
  id:number; 
  type:string; 
  title:string; 
  description:string; 
  room:string|null; 
  status:string; 
  assigned_to:string|null; 
  created_at:string; 
  completed_at:string|null; 
  report_count:number; 
  duplicate_candidates:any[]};

type User = {
  id: number;
  username: string;
  role: "admin" | "worker";
  discord_id: string | null;
  active: boolean;
};

type DuplicateMatch = {
  id: number;
  score: number;
  new_ticket: {
    id: number;
    title: string;
    description: string;
    room: string | null;
    created_at: string;
  };
  candidate_ticket: {
    id: number;
    title: string;
    description: string;
    room: string | null;
    status: string;
    created_at: string;
  };
};

function getCommonWords(text1: string, text2: string): Set<string> {
  const words1 = text1.match(/\p{L}[\p{L}\p{N}_-]*/gu) || [];
  const words2 = new Set(
    (text2.match(/\p{L}[\p{L}\p{N}_-]*/gu) || [])
      .map(word => word.toLowerCase())
  );

  return new Set(
    words1
      .map(word => word.toLowerCase())
      .filter(word => words2.has(word))
  );
}

function highlightCommonWords(text: string, common: Set<string>) {
  return text.split(/(\p{L}[\p{L}\p{N}_-]*)/gu).map((part, index) => {
    if (common.has(part.toLowerCase())) {
      return (
        <span
          key={index}
          style={{
            backgroundColor: "#d1fae5",
            color: "#065f46",
            borderRadius: "3px",
            padding: "1px 2px",
          }}
        >
          {part}
        </span>
      );
    }

    return part;
  });
}

function getHistoryAction(action: string, language: Language): string {
  const labels: Record<string, Record<Language, string>> = {
    report_created: { sv: "Rapport skapad", en: "Report created" },
    possible_duplicate_detected: {
      sv: "Möjlig dubblett upptäckt",
      en: "Possible duplicate detected",
    },
    claimed: { sv: "Ärende tilldelat", en: "Ticket assigned" },
    completed: { sv: "Ärende avslutat", en: "Ticket completed" },
    reopened_after_admin_discussion: {
      sv: "Ärende återöppnat",
      en: "Ticket reopened",
    },
    comment_added: { sv: "Kommentar tillagd", en: "Comment added" },
    comment_edited: { sv: "Kommentar redigerad", en: "Comment edited" },
    comment_deleted: { sv: "Kommentar borttagen", en: "Comment deleted" },
    tickets_merged: { sv: "Ärenden sammanfogade", en: "Tickets merged" },
  };

  return labels[action]?.[language] || action;
}
function getHistoryDetails(
  action: string,
  details: string | null,
  language: Language
): string {
  if (!details) return "";

  const isEnglish = language === "en";

  if (action === "report_created") {
    const reportId = details.match(/report_id=(\d+)/)?.[1];
    const source = details.match(/source=([^;]+)/)?.[1];

    if (isEnglish) {
      return `Report${reportId ? ` #${reportId}` : ""} was submitted via ${
        source === "web" ? "the web form" : source || "unknown source"
      }.`;
    }

    return `Rapport${reportId ? ` #${reportId}` : ""} skickades via ${
      source === "web" ? "webbformuläret" : source || "okänd källa"
    }.`;
  }

  if (action === "possible_duplicate_detected") {
    const matches = [...details.matchAll(/ticket=(\d+),score=([\d.]+)/g)];

    if (matches.length === 0) {
      return isEnglish
        ? "The system found possible duplicates."
        : "Systemet hittade möjliga dubbletter.";
    }

    return (isEnglish
      ? "Similar tickets found: "
      : "Liknande ärenden hittades: ") +
      matches
        .map((match) =>
          `#${match[1]} (${Number(match[2]).toLocaleString(
            isEnglish ? "en-GB" : "sv-SE"
          )} % ${isEnglish ? "similarity" : "likhet"})`
        )
        .join(", ") +
      ".";
  }

  if (action === "tickets_merged") {
    const sourceId = details.match(/source_ticket_id=(\d+)/)?.[1];

    if (isEnglish) {
      return sourceId
        ? `Ticket #${sourceId} was merged into this ticket.`
        : "Another ticket was merged into this ticket.";
    }

    return sourceId
      ? `Ärende #${sourceId} slogs ihop med detta ärende.`
      : "Ett annat ärende slogs ihop med detta ärende.";
  }

  if (action === "comment_edited") {
    const commentId = details.match(/comment_id=(\d+)/)?.[1];
    const oldBody = details.match(/Före: ([\s\S]*?)\nEfter: /)?.[1];
    const newBody = details.match(/\nEfter: ([\s\S]*)$/)?.[1];

    return isEnglish
      ? `Comment${commentId ? ` #${commentId}` : ""} was edited.\n` +
          (oldBody !== undefined ? `Previous: ${oldBody}\n` : "") +
          (newBody !== undefined ? `Current: ${newBody}` : "")
      : `Kommentar${commentId ? ` #${commentId}` : ""} redigerades.\n` +
          (oldBody !== undefined ? `Tidigare: ${oldBody}\n` : "") +
          (newBody !== undefined ? `Nuvarande: ${newBody}` : "");
  }

  if (action === "comment_deleted") {
    const commentId = details.match(/comment_id=(\d+)/)?.[1];
    const deletedBody = details.match(/Borttagen kommentar: ([\s\S]*)$/)?.[1];

    return isEnglish
      ? `Comment${commentId ? ` #${commentId}` : ""} was deleted.` +
          (deletedBody ? ` Content: ${deletedBody}` : "")
      : `Kommentar${commentId ? ` #${commentId}` : ""} togs bort.` +
          (deletedBody ? ` Innehåll: ${deletedBody}` : "");
  }

  return details;
}


function App() {
  const [language, setLanguage] = useState<Language>(getInitialLanguage);

  function changeLanguage(newLanguage: Language) {
    setLanguage(newLanguage);
    saveLanguage(newLanguage);
  }
  const t = (key: Parameters<typeof translate>[1]) =>
    translate(language, key);
  const [users, setUsers] = useState<User[]>([]);
  const [token,setToken] = useState(localStorage.getItem("rt_token") || "");
  const [role,setRole] = useState(localStorage.getItem("rt_role") || "");
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [username,setUsername] = useState("");
  const [password,setPassword] = useState("");
  const [tickets,setTickets] = useState<Ticket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [completingTicket, setCompletingTicket] = useState<Ticket | null>(null);
  const [completionDescription, setCompletionDescription] = useState("");
  const [completionError, setCompletionError] = useState("");
  const [ticketDetails, setTicketDetails] = useState<any>(null);
  const [ticketHistory, setTicketHistory] = useState<any[]>([]);
  const [ticketComments, setTicketComments] = useState<any[]>([]);
  const [newComment, setNewComment] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
  const [editingCommentBody, setEditingCommentBody] = useState("");
  const [ticketImages, setTicketImages] = useState<Record<number, string>>({});
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [rooms,setRooms] = useState<Room[]>([]);
  const [adminRooms, setAdminRooms] = useState<AdminRoom[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateMatch[]>([]);
  const [newUsername, setNewUsername] = useState("");
  const [newPassword,setNewPassword] = useState("");
  const [newRole,setNewRole] = useState<"admin"|"worker">("worker");
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [kind,setKind] = useState("fault");
  const [roomId,setRoomId] = useState("");
  const [qrRoomToken] = useState(
  new URLSearchParams(window.location.search).get("room") || ""
);

useEffect(() => {
  if (!qrRoomToken) return;

  fetch(`/api/public/rooms/${encodeURIComponent(qrRoomToken)}`)
    .then(async response => {
      if (!response.ok) throw new Error(t("invalidQrCode"));
      return response.json();
    })
    .then(room => setRoomId(String(room.id)))
    .catch(() => setError(t("invalidQrCode")));
}, [qrRoomToken]);
  const [title,setTitle] = useState("");
  const [description,setDescription] = useState("");
  const [uploads,setUploads] = useState<FileList|null>(null);
  const [tab,setTab] = useState<"board"|"public"|"users"|"duplicates"|"rooms">(qrRoomToken ? "public" : "board");  
  
  async function api(path:string, options:RequestInit = {}) {
    const headers = new Headers(options.headers || {});
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(`${API}${path}`, {...options, headers});
    if (!response.ok) {
      const data = await response.json().catch(() => ({
        detail: t("genericError"),
      }));
      throw new Error(data.detail || `HTTP ${response.status}`);
    }
    return response.status === 204 ? null : response.json();
  }

    async function openTicket(ticket: Ticket) {
    setSelectedTicket(ticket);
    setDetailsLoading(true);
    setTicketDetails(null);
    setTicketHistory([]);
    setTicketComments([]);
    setTicketImages({});
    setError("");

    try {
      const [details, history, comments] = await Promise.all([
        api(`/api/tickets/${ticket.id}/details`),
        api(`/api/tickets/${ticket.id}/history`),
        api(`/api/tickets/${ticket.id}/comments`),
      ]);

      setTicketDetails(details);
      setTicketHistory(history);
      setTicketComments(comments);

      const images: Record<number, string> = {};

      for (const report of details.reports) {
        for (const attachment of report.attachments) {
          const response = await fetch(
            `/api/tickets/${ticket.id}/attachments/${attachment.id}`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          );

          if (response.ok) {
            const blob = await response.blob();
            images[attachment.id] = URL.createObjectURL(blob);
          }
        }
      }

      setTicketImages(images);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setDetailsLoading(false);
    }
  }

  async function addComment() {
  if (!selectedTicket || !newComment.trim()) return;

  setError("");
  setNotice("");

  try {
    await api(`/api/tickets/${selectedTicket.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: newComment.trim() })
    });

    const comments = await api(`/api/tickets/${selectedTicket.id}/comments`);
    const history = await api(`/api/tickets/${selectedTicket.id}/history`);

    setTicketComments(comments);
    setTicketHistory(history);
    setNewComment("");
    setNotice(t("commentAdded"));
  } catch (e: any) {
    setError(e.message);
  }
}

    async function saveComment(commentId: number) {
    if (!selectedTicket) return;

    setError("");
    setNotice("");

    try {
      await api(`/api/tickets/${selectedTicket.id}/comments/${commentId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: editingCommentBody })
      });

      const comments = await api(`/api/tickets/${selectedTicket.id}/comments`);
      const history = await api(`/api/tickets/${selectedTicket.id}/history`);

      setTicketComments(comments);
      setTicketHistory(history);
      setEditingCommentId(null);
      setEditingCommentBody("");
      setNotice(t("commentUpdated"));
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function deleteComment(commentId: number) {
    if (!selectedTicket) return;

    if (!window.confirm(t("confirmDeleteComment"))) return;

    setError("");
    setNotice("");

    try {
      await api(`/api/tickets/${selectedTicket.id}/comments/${commentId}`, {
        method: "DELETE"
      });

      const comments = await api(`/api/tickets/${selectedTicket.id}/comments`);
      const history = await api(`/api/tickets/${selectedTicket.id}/history`);

      setTicketComments(comments);
      setTicketHistory(history);
      setNotice(t("commentDeleted"));
    } catch (e: any) {
      setError(e.message);
    }
  }

  async function load() {
    try {
      const [t,r] = await Promise.all([api("/api/tickets"), fetch("/api/rooms").then(x=>x.json())]);
      setTickets(t); setRooms(r);
    } catch(e:any) { setError(e.message); }
  }
    
  async function loadAdminRooms() {
  try {
    const data = await api("/api/admin/rooms");
    setAdminRooms(data);
  } catch (e: any) {
    setError(e.message);
  }
}

    async function loadUsers() {
      try {
        const data = await api("/api/admin/users");
        setUsers(data);
      } catch (e: any) {
        setError(e.message);
      }
    }
  async function loadDuplicates() {
  setError("");
  setNotice("");

  try {
    const scan = await api("/api/admin/duplicates/scan", {
      method: "POST",
    });

    const data = await api("/api/admin/duplicates");
    setDuplicates(data);

   setNotice(
      t("duplicateScanComplete").replace("{count}", String(scan.created))
    );
  } catch (e: any) {
    setError(e.message);
  }
}
async function decideDuplicate(
  matchId: number,
  decision: "linked" | "rejected",
  mainTicketId?: number
) {
  setError("");
  setNotice("");

  try {
    const data = new FormData();
    data.append("decision", decision);

    if (mainTicketId !== undefined) {
      data.append("main_ticket_id", String(mainTicketId));
    }

    await api(`/api/admin/duplicates/${matchId}/decision`, {
      method: "POST",
      body: data,
    });

    await loadDuplicates();
    await load();

    setNotice(
      decision === "linked"
        ? t("ticketsMerged").replace("{id}", String(mainTicketId))
        : t("duplicateRejected")
    );
  } catch (e: any) {
    setError(e.message);
  }
}
  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");

    try {
      await api("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: newUsername,
          password: newPassword,
          role: newRole,
        }),
      });

      setNewUsername("");
      setNewPassword("");
      setNewRole("worker");
      await loadUsers();
      setNotice(t("userCreated"));
    } catch (e: any) {
      setError(e.message);
    }
  }
  async function updateUser(
    userId: number,
    username: string,
    role: "admin" | "worker"
  ) {
    setError("");
    setNotice("");

    try {
      await api(`/api/admin/users/${userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, role }),
      });

      await loadUsers();
      setNotice(t("userUpdated"));
    } catch (e: any) {
      setError(e.message);
    }
  }


    async function updateUserDiscord(userId: number, discordId: string | null) {
      setError("");
      setNotice("");

      try {
        await api(`/api/admin/users/${userId}/discord`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ discord_id: discordId }),
        });

        await loadUsers();
        setNotice(t("discordUpdated"));
      } catch (e: any) {
        setError(e.message);
      }
    }
  async function resetUserPassword(userId: number, password: string) {
    setError("");
    setNotice("");

    try {
      await api(`/api/admin/users/${userId}/password`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      setNotice(t("passwordReset"));
    } catch (e: any) {
      setError(e.message);
    }
  }




  async function updateUserStatus(userId: number, active: boolean) {
    setError("");
    setNotice("");

    try {
      await api(`/api/admin/users/${userId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });

      await loadUsers();
      setNotice(active ? t("accountActivated") : t("accountDeactivated"));    } catch (e: any) {
      setError(e.message);
    }
  }

  useEffect(()=>{ if(token) load(); else fetch("/api/rooms").then(r=>r.json()).then(setRooms).catch(()=>{}); },[token]);

  async function login(e:React.FormEvent) {
    e.preventDefault(); setError("");
    try {
      const r = await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,password})});
      const d=await r.json(); if (!r.ok) throw new Error(d.detail || t("loginFailed"));
      localStorage.setItem("rt_token", d.access_token);
      localStorage.setItem("rt_role", d.role);
      setToken(d.access_token);
      setRole(d.role);

      const me = await fetch("/api/auth/me", {
        headers: { Authorization: `Bearer ${d.access_token}` }
      });

      if (!me.ok) throw new Error(t("userDetailsFetchFailed"));

      const currentUser = await me.json();
      setCurrentUserId(currentUser.id);
    } catch(e:any){setError(e.message);}
  }
  async function submitReport(e:React.FormEvent) {
    e.preventDefault(); setError(""); setNotice("");
    const data=new FormData(); data.append("kind",kind); data.append("room_id",roomId); data.append("title",title); data.append("description",description);
    if(uploads) Array.from(uploads).slice(0,4).forEach(f=>data.append("files",f));
    try {
      const r=await fetch("/api/public/reports",{method:"POST",body:data});
      const d=await r.json(); if (!r.ok) throw new Error(d.detail || t("reportSubmitFailed"));
      setNotice(t("reportSubmitted").replace("{id}", String(d.ticket_id)));
      setTitle("");setDescription("");setUploads(null);
    } catch(e:any){setError(e.message);}
  }
  async function action(path:string) {
    setError("");setNotice("");
    try { await api(path,{method:"POST"}); await load(); setNotice(t("ticketUpdated")); }
    catch(e:any){setError(e.message);}
  }

async function completeTicket() {
  if (!completingTicket) return;

  if (!completionDescription.trim()) {
    setCompletionError(t("completionRequired"));
    return;
  }

  setCompletionError("");
  setError("");
  setNotice("");

  try {
    await api(`/api/tickets/${completingTicket.id}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        completion_description: completionDescription.trim()
      })
    });

    setCompletingTicket(null);
    setCompletionDescription("");
    await load();
    setNotice(t("ticketCompleted"));
  } catch (e: any) {
    setError(e.message);
  }
}

function logout() {
  localStorage.removeItem("rt_token");
  localStorage.removeItem("rt_role");

  setToken("");
  setRole("");
  setCurrentUserId(null);
  setTickets([]);
  setUsers([]);
  setDuplicates([]);
  setTab("board");
  setError("");
  setNotice("");
}  const columns = [
  { id: "new" },
  { id: "in_progress" },
  { id: "done" },
];

  return <main className="shell">
    <header><div><div className="eyebrow">{t("appName")}</div><h1>RoomTask</h1></div>
    <nav>
      <button
        className={tab === "board" ? "active" : ""}
        onClick={() => setTab("board")}
      >
        {t("workspace")}
      </button>

      <button
        className={tab === "public" ? "active" : ""}
        onClick={() => setTab("public")}
      >
        {t("report_issue")}
      </button> 

      {token && role === "admin" && (
        <button
          className={tab === "users" ? "active" : ""}
          onClick={() => {
            console.log("Klickade på Användare", { role, token: !!token });
            setTab("users");
            loadUsers();
          }}
        >
          {t("users")}
        </button>
      )}
      {token && role === "admin" && (
        <button
          className={tab === "rooms" ? "active" : ""}
          onClick={() => {
            setTab("rooms");
            loadAdminRooms();
          }}
        >
          {t("qrCodes")}
        </button>
      )}
      {token && role === "admin" && (
        <button
          className={tab === "duplicates" ? "active" : ""}
          onClick={() => {
            setTab("duplicates");
            loadDuplicates();
          }}
        >
          {t("duplicates")}
        </button>
      )}

      {token && <button onClick={logout}>{t("logout")}</button>}
    </nav>

    <div className="language-switch">
      <button
        type="button"
        className={language === "sv" ? "active" : ""}
        onClick={() => changeLanguage("sv")}
      >
        Svenska
      </button>
      <button
        type="button"
        className={language === "en" ? "active" : ""}
        onClick={() => changeLanguage("en")}
      >
        English
      </button>
    </div>
    </header>
    {error&&<div className="alert error">{error}</div>}{notice&&<div className="alert success">{notice}</div>}


    {tab === "public" && (
      <section className="panel narrow">
        <h2>{t("submitReportTitle")}</h2>
        <p className="muted">{t("anonymousReport")}</p>

        <form onSubmit={submitReport}>
          <label>
            {t("reportType")}
            <select value={kind} onChange={e => setKind(e.target.value)}>
              <option value="fault">{t("faultReport")}</option>
              <option value="request">{t("requestReport")}</option>
            </select>
          </label>

          <label>
            {t("room")}
            <select
              required
              value={roomId}
              onChange={e => setRoomId(e.target.value)}
            >
              <option value="">{t("chooseRoom")}</option>
              {rooms.map(r => (
                <option value={r.id} key={r.id}>{r.name}</option>
              ))}
            </select>
          </label>

          <label>
            {t("reportTitle")}
            <input
              required
              minLength={3}
              maxLength={180}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={t("reportTitlePlaceholder")}
            />
          </label>

          <label>
            {t("description")}
            <textarea
              required
              minLength={5}
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={5}
              placeholder={t("reportDescriptionPlaceholder")}
            />
          </label>

          <label>
            {t("imageEvidence")}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={e => setUploads(e.target.files)}
            />
          </label>

          <button className="primary">{t("sendReport")}</button>
        </form>
      </section>
    )}



{tab === "users" && token && role === "admin" && (
  <section className="panel">
    <h2>{t("userAdministration")}</h2>
    <p className="muted">{t("manageAccounts")}</p>

    <form onSubmit={createUser}>
      <h3>{t("createUser")}</h3>

      <label>
        {t("username")}
        <input
          required
          minLength={3}
          maxLength={80}
          value={newUsername}
          onChange={e => setNewUsername(e.target.value)}
        />
      </label>

      <label>
        {t("password")}
        <input
          type="password"
          required
          minLength={12}
          value={newPassword}
          onChange={e => setNewPassword(e.target.value)}
        />
      </label>

      <label>
        {t("permission")}
        <select
          value={newRole}
          onChange={e => setNewRole(e.target.value as "admin" | "worker")}
        >
          <option value="worker">{t("worker")}</option>
          <option value="admin">{t("admin")}</option>
        </select>
      </label>

      <button className="primary">{t("createUser")}</button>
    </form>

    <h3>{t("existingUsers")}</h3>

    {users.map(u => (
      <article className="ticket" key={u.id}>
        <b>#{u.id} · {u.username}</b>

        <p className="muted">
          {t("role")}: {u.role === "admin" ? t("admin") : t("worker")}
          {" · "}
          {t("status")}: {u.active ? t("active") : t("inactive")}
        </p>

        <button
          onClick={() => {
            const username = window.prompt(t("newUsernamePrompt"), u.username);
            if (username === null) return;

            const role = window.prompt(t("rolePrompt"), u.role);
            if (role !== "admin" && role !== "worker") return;

            updateUser(u.id, username, role);
          }}
        >
          {t("changeUser")}
        </button>

        <button
          onClick={() => {
            const password = window.prompt(t("newPasswordPrompt"));
            if (password) resetUserPassword(u.id, password);
          }}
        >
          {t("resetPassword")}
        </button>

        <button
          onClick={() => {
            const discordId = window.prompt(
              t("discordIdPrompt"),
              u.discord_id || ""
            );

            if (discordId === null) return;

            updateUserDiscord(u.id, discordId.trim() || null);
          }}
        >
          {u.discord_id ? t("changeDiscord") : t("linkDiscord")}
        </button>

        <p className="muted">
          {t("discordIdLabel")}: {u.discord_id || t("notLinked")}
        </p>
      </article>
    ))}
  </section>
)}


{tab === "rooms" && token && role === "admin" && (
  <section className="panel">
    <div className="toolbar">
      <div>
        <h2>{t("qrRoomsTitle")}</h2>
        <p className="muted">
          {t("qrRoomsDescription")}
        </p>
      </div>
      <button onClick={loadAdminRooms}>{t("refresh")}</button>
    </div>

    <div className="room-qr-grid">
      {adminRooms.map(room => (
        <article className="ticket" key={room.id}>
          <h3>{room.name}</h3>

          <div className="qr-code">
            <QRCodeSVG
              value={`${window.location.origin}/?room=${encodeURIComponent(room.qr_token)}`}
              size={220}
              level="H"
            />
          </div>

          <p className="muted">
            {room.active ? t("activeRoom") : t("inactiveRoom")}
          </p>

          <button
            onClick={() => window.open(
              `/?room=${encodeURIComponent(room.qr_token)}`,
              "_blank"
            )}
          >
            {t("openReportForm")}
          </button>
        </article>
      ))}

      {adminRooms.length === 0 && (
        <p className="muted">{t("noRoomsRegistered")}</p>
      )}
    </div>
  </section>
)}


{tab === "duplicates" && token && role === "admin" && (
  <section className="panel">
    <div className="toolbar">
      <div>
        <h2>{t("duplicateReview")}</h2>
        <p className="muted">
          {t("duplicateReviewDescription")}
        </p>
      </div>
      <button onClick={loadDuplicates}>{t("refresh")}</button>
    </div>

    {duplicates.length === 0 ? (
      <p className="muted">{t("pendingDuplicateSuggestions")}</p>
    ) : (
      duplicates.map(match => (
        <article className="ticket" key={match.id}>
          <div className="ticket-top">
            <b>{t("duplicateSuggestion")} #{match.id}</b>
            <span className="tag">
              {t("match")}: {match.score} %
            </span>
          </div>

          <div className="board">
            <section className="column">
              <h3>{t("newTicket")} #{match.new_ticket.id}</h3>
              <b>{match.new_ticket.title}</b>
              <p className="muted">
                {t("room")}: {match.new_ticket.room || t("unknownRoom")}
              </p>
              <p>
                {highlightCommonWords(
                  match.new_ticket.description,
                  getCommonWords(
                    match.new_ticket.description,
                    match.candidate_ticket.description
                  )
                )}
              </p>
            </section>

            <section className="column">
              <h3>{t("existingTicket")} #{match.candidate_ticket.id}</h3>
              <b>{match.candidate_ticket.title}</b>
              <p className="muted">
                {t("room")}: {match.candidate_ticket.room || t("unknownRoom")}
              </p>
              <p>
                {highlightCommonWords(
                  match.candidate_ticket.description,
                  getCommonWords(
                    match.candidate_ticket.description,
                    match.new_ticket.description
                  )
                )}
              </p>
              <p className="muted">
                {t("status")}: {
                  match.candidate_ticket.status === "new"
                    ? t("newStatus")
                    : match.candidate_ticket.status === "in_progress"
                      ? t("inProgressStatus")
                      : match.candidate_ticket.status === "done"
                        ? t("doneStatus")
                        : match.candidate_ticket.status
                }
              </p>
            </section>
          </div>

          <div className="actions">
            <button
              className="primary"
              onClick={() =>
                decideDuplicate(match.id, "linked", match.new_ticket.id)
              }
            >
              {t("keepNewTicket")} #{match.new_ticket.id}
            </button>

            <button
              onClick={() =>
                decideDuplicate(match.id, "linked", match.candidate_ticket.id)
              }
            >
              {t("keepExistingTicket")} #{match.candidate_ticket.id}
            </button>

            <button
              onClick={() => decideDuplicate(match.id, "rejected")}
            >
              {t("rejectSuggestion")}
            </button>
          </div>
        </article>
      ))
    )}
  </section>
)}


{tab === "board" && !token && (
  <section className="panel narrow">
    <h2>{t("workerLogin")}</h2>
    <p className="muted">
      {t("loginRequired")}
    </p>

    <form onSubmit={login}>
      <label>
        {t("username")}
        <input
          value={username}
          onChange={e => setUsername(e.target.value)}
          required
        />
      </label>

      <label>
        {t("password")}
        <input
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          required
        />
      </label>

      <button className="primary">{t("login")}</button>
    </form>
  </section>
)}


{tab === "board" && token && (
  <>
    <div className="toolbar">
      <div>
        <h2>{t("tickets")}</h2>
        <p className="muted">
          {t("loggedInAs")} {role === "admin" ? t("admin") : t("worker")}
        </p>
      </div>
      <button onClick={load}>{t("refresh")}</button>
    </div>

    <div className="board">
      {columns.map(col => (
        <section className="column" key={col.id}>
          <h3>
            {col.id === "new"
              ? t("newStatus")
              : col.id === "in_progress"
                ? t("inProgressStatus")
                : t("doneStatus")}
            <span>
              {tickets.filter(ticket => ticket.status === col.id).length}
            </span>
          </h3>

          {tickets
            .filter(ticket => ticket.status === col.id)
            .map(ticket => (
              <article
                className="ticket"
                key={ticket.id}
                onClick={() => openTicket(ticket)}
              >
                <div className="ticket-top">
                  <b>#{ticket.id} · {ticket.title}</b>
                  <span className={`tag ${ticket.type}`}>
                    {ticket.type === "fault" ? t("fault") : t("request")}
                  </span>
                </div>

                <p className="muted">
                  {ticket.room || t("unknownLocation")} · {ticket.report_count} {t("reportCount")}
                </p>

                <p>{ticket.description}</p>

                <p className="muted">
                  {t("responsible")}: {ticket.assigned_to || t("nobody")}
                </p>

                {ticket.duplicate_candidates.length > 0 && (
                  <p className="warn">
                    {t("possibleDuplicate")}
                  </p>
                )}

                <div
                  className="actions"
                  onClick={e => e.stopPropagation()}
                >
                  {ticket.status === "new" && role === "worker" && (
                    <button
                      className="primary"
                      onClick={() => action(`/api/tickets/${ticket.id}/claim`)}
                    >
                      {t("claimTicket")}
                    </button>
                  )}

                  {ticket.status === "in_progress" &&
                    (role === "admin" || ticket.assigned_to) && (
                      <button
                        className="primary"
                        onClick={() => {
                          setCompletingTicket(ticket);
                          setCompletionDescription("");
                          setError("");
                          setCompletionError("");
                        }}
                      >
                        {t("markComplete")}
                      </button>
                    )}

                  {ticket.status === "done" && role === "worker" && (
                    <button
                      onClick={() => action(`/api/tickets/${ticket.id}/reopen`)}
                    >
                      {t("reopenTicket")}
                    </button>
                  )}
                </div>
              </article>
            ))}
        </section>
      ))}
    </div>
  </>
)}


{selectedTicket && (
  <div
    className="modal-backdrop"
    onClick={() => setSelectedTicket(null)}
  >
    <div
      className="ticket-modal"
      onClick={e => e.stopPropagation()}
    >
      <div className="modal-header">
        <div>
          <h2>{t("ticket")} #{selectedTicket.id}</h2>
          <p className="muted">{selectedTicket.title}</p>
        </div>

        <button onClick={() => setSelectedTicket(null)}>
          ✕
        </button>
      </div>

      {detailsLoading ? (
        <p>{t("ticketLoading")}</p>
      ) : (
        <>
          <section>
            <h3>{t("ticketDescription")}</h3>
            <p>{selectedTicket.description}</p>
            <p className="muted">
              {t("location")}: {selectedTicket.room || t("unknownLocation")}
            </p>
          </section>

          <section>
            <h3>{t("originalReports")}</h3>

            {ticketDetails?.reports?.length ? (
              ticketDetails.reports.map((report: any) => (
                <article className="detail-report" key={report.id}>
                  <b>{t("report")} #{report.id}</b>
                  <p className="muted">
                    {report.reporter || report.source} ·{" "}
                    {new Date(report.created_at).toLocaleString(
                      language === "sv" ? "sv-SE" : "en-GB"
                    )}
                  </p>
                  <p>{report.description}</p>

                  {report.attachments.map((attachment: any) => (
                    <div key={attachment.id}>
                      {ticketImages[attachment.id] && (
                        <img
                          className="ticket-image"
                          src={ticketImages[attachment.id]}
                          alt={attachment.name}
                        />
                      )}
                      <p className="muted">{attachment.name}</p>
                    </div>
                  ))}
                </article>
              ))
            ) : (
              <p className="muted">{t("noReportsFound")}</p>
            )}
          </section>

          <section>
            <h3>{t("comments")}</h3>

            <div className="comment-form">
              <textarea
                value={newComment}
                onChange={e => setNewComment(e.target.value)}
                placeholder={t("writeComment")}
                maxLength={4000}
                rows={3}
              />
              <button
                onClick={addComment}
                disabled={!newComment.trim()}
              >
                {t("sendComment")}
              </button>
            </div>

            {ticketComments.map(comment => {
              const canManageComment =
                role === "admin" || comment.user_id === currentUserId;

              return (
                <article className="detail-report" key={comment.id}>
                  <b>{comment.username}</b>

                  {editingCommentId === comment.id ? (
                    <>
                      <textarea
                        value={editingCommentBody}
                        onChange={e => setEditingCommentBody(e.target.value)}
                        maxLength={4000}
                        rows={4}
                      />

                      <button
                        onClick={() => saveComment(comment.id)}
                        disabled={!editingCommentBody.trim()}
                      >
                        {t("save")}
                      </button>

                      <button
                        onClick={() => {
                          setEditingCommentId(null);
                          setEditingCommentBody("");
                        }}
                      >
                        {t("cancel")}
                      </button>
                    </>
                  ) : (
                    <>
                      <p>{comment.body}</p>

                      {canManageComment && (
                        <div>
                          <button
                            onClick={() => {
                              setEditingCommentId(comment.id);
                              setEditingCommentBody(comment.body);
                            }}
                          >
                            {t("editComment")}
                          </button>

                          <button onClick={() => deleteComment(comment.id)}>
                            {t("deleteComment")}
                          </button>
                        </div>
                      )}
                    </>
                  )}

                  <p className="muted">
                    {new Date(comment.created_at).toLocaleString(
                      language === "sv" ? "sv-SE" : "en-GB"
                    )}
                  </p>
                </article>
              );
            })}

            {ticketComments.length === 0 && (
              <p className="muted">{t("noComments")}</p>
            )}
          </section>

          <section>
            <h3>{t("history")}</h3>

            {[...ticketHistory].reverse().map(item => (
              <article className="detail-history" key={item.id}>
                <b>
                  {item.actor === "system"
                    ? t("system")
                    : item.actor === "admin"
                      ? t("admin")
                      : item.actor}
                </b>
                {" · "}
                {getHistoryAction(item.action, language)}

                {item.details && (
                  <p>
                    {getHistoryDetails(item.action, item.details, language)}
                  </p>
                )}

                <p className="muted">
                  {new Date(item.created_at).toLocaleString(
                    language === "sv" ? "sv-SE" : "en-GB"
                  )}
                </p>
              </article>
            ))}

            {ticketHistory.length === 0 && (
              <p className="muted">{t("noHistory")}</p>
            )}
          </section>
        </>
      )}
    </div>
  </div>
)}

{completingTicket && (
  <div
    className="modal-backdrop"
    onClick={() => setCompletingTicket(null)}
  >
    <div
      className="ticket-modal"
      onClick={e => e.stopPropagation()}
    >
      <div className="modal-header">
        <div>
          <h2>{t("completionTitle")}</h2>
          <p className="muted">
            {t("ticket")} #{completingTicket.id}: {completingTicket.title}
          </p>
        </div>

        <button onClick={() => setCompletingTicket(null)}>
          ✕
        </button>
      </div>

      <section>
        <h3>{t("whatDidYouDo")}</h3>
        <p className="muted">
          {t("completionDescription")}
        </p>

        <textarea
          rows={5}
          maxLength={4000}
          value={completionDescription}
          onChange={e => {
            setCompletionDescription(e.target.value);
            setCompletionError("");
          }}
          placeholder={t("completionPlaceholder")}
        />

        {completionError && (
          <p className="error">{completionError}</p>
        )}
      </section>

      <div className="actions">
        <button onClick={() => setCompletingTicket(null)}>
          {t("cancel")}
        </button>

        <button
          className="primary"
          onClick={completeTicket}
        >
          {t("confirmComplete")}
        </button>
      </div>
    </div>
  </div>
)}



  </main>;
}
export default App;
