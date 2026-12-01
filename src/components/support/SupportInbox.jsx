"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { readJson } from "../../services/adminApi.js";
import Dropdown from "../shared/Dropdown.jsx";

const categoryLabels = {
  ACCOUNT_ACCESS: "Account access",
  TECHNICAL_ISSUE: "Technical issue",
  PRIVACY_DATA: "Privacy and data",
  OTHER: "Other",
};
const priorityLabels = { LOW: "Low", NORMAL: "Normal", HIGH: "High", URGENT: "Urgent" };
const readOptions = [{ value: "", label: "All requests" }, { value: "unread", label: "Unread" }, { value: "read", label: "Read" }];
const responseOptions = [{ value: "", label: "All replies" }, { value: "unresponded", label: "Unresponded" }, { value: "responded", label: "Responded" }];
const priorityOptions = [{ value: "", label: "All priorities" }, ...Object.entries(priorityLabels).map(([value, label]) => ({ value, label }))];
const categoryOptions = [{ value: "", label: "All topics" }, ...Object.entries(categoryLabels).map(([value, label]) => ({ value, label }))];

function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

function makeIdempotencyKey() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function RequestIndicators({ ticket }) {
  return <span className="support-request-indicators">
    <span className={`support-read-state ${ticket.adminUnread ? "is-unread" : "is-read"}`}>{ticket.adminUnread ? "Unread" : "Read"}</span>
    <span className={`support-response-state ${ticket.adminNeedsReply ? "is-unresponded" : "is-responded"}`}>{ticket.adminNeedsReply ? "Unresponded" : "Responded"}</span>
  </span>;
}

export default function SupportInbox({ refreshSignal = 0 }) {
  const [tab, setTab] = useState("requests");
  const [summary, setSummary] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [selectedId, setSelectedId] = useState("");
  const [ticketData, setTicketData] = useState(null);
  const [filters, setFilters] = useState({ read: "", response: "", priority: "", category: "", search: "" });
  const [page, setPage] = useState(1);
  const [failedJobs, setFailedJobs] = useState([]);
  const [failedPagination, setFailedPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [failedPage, setFailedPage] = useState(1);
  const [queueLoading, setQueueLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [failedLoading, setFailedLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retryingId, setRetryingId] = useState("");
  const [message, setMessage] = useState("");
  const [internalNote, setInternalNote] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadVersion, setReloadVersion] = useState(0);
  const [urlReady, setUrlReady] = useState(false);
  const ticket = tab === "requests" && selectedId ? ticketData : null;

  useEffect(() => {
    const ticketNumber = new URLSearchParams(window.location.search).get("ticket");
    if (ticketNumber) setFilters((current) => ({ ...current, search: ticketNumber }));
    setUrlReady(true);
  }, []);

  // Keep the inbox current while it is open, without polling in a background tab.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setReloadVersion((value) => value + 1);
    }, 20000);
    return () => window.clearInterval(timer);
  }, []);

  const loadQueue = useCallback(async () => {
    setQueueLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: "25" });
    for (const key of ["read", "response", "priority", "category"]) if (filters[key]) params.set(key, filters[key]);
    if (filters.search.trim()) params.set("search", filters.search.trim());
    try {
      const result = await readJson(`/api/admin/support/tickets?${params}`);
      const rows = result.data || [];
      setTickets(rows);
      setPagination(result.pagination || { page, limit: 25, total: rows.length, totalPages: 1 });
      setSelectedId((current) => current && rows.some((row) => row.id === current) ? current : (rows[0]?.id || ""));
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setQueueLoading(false);
    }
  }, [filters, page]);

  const loadSummary = useCallback(async () => {
    try {
      const result = await readJson("/api/admin/support/summary");
      setSummary(result.data || {});
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  const loadFailedJobs = useCallback(async () => {
    setFailedLoading(true);
    try {
      const result = await readJson(`/api/admin/support/email-outbox/failed?page=${failedPage}&limit=25`);
      setFailedJobs(result.data || []);
      setFailedPagination(result.pagination || { page: failedPage, limit: 25, total: 0, totalPages: 1 });
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setFailedLoading(false);
    }
  }, [failedPage]);

  useEffect(() => {
    if (!urlReady) return undefined;
    const timer = setTimeout(() => {
      loadSummary();
      if (tab === "requests") loadQueue();
      else loadFailedJobs();
    }, filters.search ? 220 : 0);
    return () => clearTimeout(timer);
  }, [urlReady, refreshSignal, reloadVersion, tab, loadSummary, loadQueue, loadFailedJobs, filters.search]);

  useEffect(() => {
    if (!urlReady || tab !== "requests" || !selectedId) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      if (!active) return;
      setDetailLoading(true);
      try {
        const result = await readJson(`/api/admin/support/tickets/${encodeURIComponent(selectedId)}`);
        if (active) {
          setTicketData(result.data);
          setTickets((current) => current.map((row) => row.id === selectedId ? { ...row, adminUnread: false } : row));
          await loadQueue();
          await loadSummary();
          setError("");
        }
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally {
        if (active) setDetailLoading(false);
      }
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [urlReady, selectedId, tab, refreshSignal, reloadVersion, loadQueue, loadSummary]);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setSelectedId("");
    setTicketData(null);
    setPage(1);
  };

  const patchTicket = async (changes, successMessage) => {
    if (!ticket) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await readJson(`/api/admin/support/tickets/${encodeURIComponent(ticket.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });
      setNotice(successMessage);
      setReloadVersion((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const body = message.trim();
    if (!ticket || !body || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await readJson(`/api/admin/support/tickets/${encodeURIComponent(ticket.id)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": makeIdempotencyKey() },
        body: JSON.stringify({ message: body, isInternal: internalNote }),
      });
      setMessage("");
      setNotice(internalNote ? "Internal note added. It was not sent to the requester." : "Reply saved and the requester notification email was queued.");
      setReloadVersion((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const retryEmail = async (job) => {
    setRetryingId(job.id);
    setError("");
    setNotice("");
    try {
      await readJson(`/api/admin/support/email-outbox/${encodeURIComponent(job.id)}/retry`, { method: "POST" });
      setNotice(`Email for ${job.ticket?.ticketNumber || "the support request"} has been queued for retry.`);
      setReloadVersion((value) => value + 1);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRetryingId("");
    }
  };

  const messageCount = useMemo(() => tickets.reduce((count, row) => count + Number(row._count?.messages || 0), 0), [tickets]);

  return (
    <section className="support-inbox-page">
      <div className="page-heading support-page-heading">
        <div><p className="eyebrow">CUSTOMER CARE</p><h1>Support inbox</h1><p>Manage requester conversations, internal notes, and delivery failures.</p></div>
        <div className="support-heading-meta"><span>{pagination.total.toLocaleString()} requests</span><span>{messageCount.toLocaleString()} messages on this page</span></div>
      </div>

      {notice && <div className="support-notice" role="status"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notice">×</button></div>}
      {error && <div className="notice-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}

      <div className="support-summary-grid">
        <button type="button" aria-pressed={filters.read === "unread"} className={"support-summary-card support-summary-clickable " + (filters.read === "unread" ? "support-summary-selected" : "")} onClick={() => updateFilter("read", filters.read === "unread" ? "" : "unread")}><span className="support-summary-icon">U</span><span className="support-summary-label">Unread</span><strong>{Number(summary?.unread || 0).toLocaleString()}</strong><small>You have not opened these requests</small></button>
        <button type="button" aria-pressed={filters.read === "read"} className={"support-summary-card support-summary-clickable " + (filters.read === "read" ? "support-summary-selected" : "")} onClick={() => updateFilter("read", filters.read === "read" ? "" : "read")}><span className="support-summary-icon">R</span><span className="support-summary-label">Read</span><strong>{Number(summary?.read || 0).toLocaleString()}</strong><small>You have opened these requests</small></button>
        <button type="button" aria-pressed={filters.response === "unresponded"} className={"support-summary-card support-summary-clickable " + (filters.response === "unresponded" ? "support-summary-selected" : "")} onClick={() => updateFilter("response", filters.response === "unresponded" ? "" : "unresponded")}><span className="support-summary-icon">?</span><span className="support-summary-label">Unresponded</span><strong>{Number(summary?.unresponded || 0).toLocaleString()}</strong><small>No reply sent by support</small></button>
        <button type="button" aria-pressed={filters.response === "responded"} className={"support-summary-card support-summary-clickable " + (filters.response === "responded" ? "support-summary-selected" : "")} onClick={() => updateFilter("response", filters.response === "responded" ? "" : "responded")}><span className="support-summary-icon">✓</span><span className="support-summary-label">Responded</span><strong>{Number(summary?.responded || 0).toLocaleString()}</strong><small>Support has replied</small></button>
        <button type="button" className={"support-summary-card support-summary-clickable " + (tab === "failed" ? "support-summary-selected" : "")} onClick={() => { setTab("failed"); setFailedPage(1); }}><span className="support-summary-icon support-summary-danger">!</span><span className="support-summary-label">Failed emails</span><strong>{Number(summary?.failedEmails || 0).toLocaleString()}</strong><small>Delivery needs attention</small></button>
      </div>

      <div className="support-tabs" role="tablist" aria-label="Support inbox views">
        <button type="button" role="tab" aria-selected={tab === "requests"} className={tab === "requests" ? "support-tab active" : "support-tab"} onClick={() => setTab("requests")}>Requests <span>{(Number(summary?.read || 0) + Number(summary?.unread || 0)).toLocaleString()}</span></button>
        <button type="button" role="tab" aria-selected={tab === "failed"} className={tab === "failed" ? "support-tab active" : "support-tab"} onClick={() => setTab("failed")}>Failed email delivery <span>{Number(summary?.failedEmails || 0)}</span></button>
      </div>

      {tab === "requests" ? (
        <div className="support-workspace">
          <section className="support-queue panel">
            <div className="support-queue-heading"><div><h2>Requests</h2><p>Newest activity appears first.</p></div><button className="refresh-button" type="button" onClick={() => setReloadVersion((value) => value + 1)} disabled={queueLoading}><span className="refresh-symbol">↻</span>Refresh</button></div>
            <div className="support-filters">
              <div className="support-filter"><span>Read status</span><Dropdown label="Filter by read status" icon="R" value={filters.read} onChange={(value) => updateFilter("read", value)} options={readOptions} /></div>
              <div className="support-filter"><span>Reply status</span><Dropdown label="Filter by reply status" icon="?" value={filters.response} onChange={(value) => updateFilter("response", value)} options={responseOptions} /></div>
              <div className="support-filter"><span>Priority</span><Dropdown label="Filter by priority" icon="!" value={filters.priority} onChange={(value) => updateFilter("priority", value)} options={priorityOptions} /></div>
              <div className="support-filter"><span>Topic</span><Dropdown label="Filter by topic" icon="T" value={filters.category} onChange={(value) => updateFilter("category", value)} options={categoryOptions} /></div>
              <label className="support-search"><span>Search reference, email, or subject</span><input type="search" value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder="Search requests" /></label>
            </div>
            <div className="support-ticket-list" aria-busy={queueLoading}>
              {queueLoading ? <div className="table-message">Loading support requests…</div> : tickets.length === 0 ? <div className="support-empty"><span>✉</span><strong>No requests found</strong><p>Try a different filter or check back when a user contacts support.</p></div> : tickets.map((row) => (
                <button type="button" key={row.id} className={`support-ticket-row ${selectedId === row.id ? "selected" : ""}`} onClick={() => setSelectedId(row.id)}>
                  <span className="support-ticket-row-top"><strong>{row.subject}</strong><span className={`support-priority support-priority-${String(row.priority).toLowerCase()}`}>{priorityLabels[row.priority] || row.priority}</span></span>
                  <span className="support-ticket-person">{row.requesterName || row.requesterEmail}</span>
                  <span className="support-ticket-row-bottom"><small>{row.ticketNumber} · {categoryLabels[row.category] || row.category}</small><RequestIndicators ticket={row} /></span>
                  <span className="support-ticket-row-foot"><span>{row._count?.messages || 0} messages</span><time>{dateLabel(row.lastMessageAt)}</time></span>
                </button>
              ))}
            </div>
            <div className="pagination"><span>{pagination.total ? `Page ${pagination.page} of ${pagination.totalPages} · ${pagination.total.toLocaleString()} total` : "No matching requests"}</span><div><button type="button" disabled={page <= 1 || queueLoading} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" disabled={page >= pagination.totalPages || queueLoading} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>
          </section>

          <section className="support-detail panel">
            {detailLoading ? <div className="table-message">Loading conversation…</div> : !ticket ? <div className="support-empty support-detail-empty"><span>◌</span><strong>Select a request</strong><p>Choose a conversation to review and respond.</p></div> : <>
              <div className="support-detail-heading"><div><p className="eyebrow">{ticket.ticketNumber} · {categoryLabels[ticket.category] || ticket.category}</p><h2>{ticket.subject}</h2><p>{ticket.requesterName && <>{ticket.requesterName} · </>}{ticket.requesterEmail}</p></div><RequestIndicators ticket={ticket} /></div>
              <div className="support-detail-controls">
                <div className="support-control"><span>Priority</span><Dropdown label="Change request priority" icon="!" value={ticket.priority} onChange={(value) => patchTicket({ priority: value }, "Request priority updated.")} options={Object.entries(priorityLabels).map(([value, label]) => ({ value, label }))} /></div>
                <button type="button" className="table-action" disabled={saving} onClick={() => patchTicket({ status: ticket.status === "SOLVED" || ticket.status === "CLOSED" ? "OPEN" : "SOLVED" }, ticket.status === "SOLVED" || ticket.status === "CLOSED" ? "Request reopened." : "Request marked resolved.")}>{ticket.status === "SOLVED" || ticket.status === "CLOSED" ? "Reopen request" : "Mark resolved"}</button>
              </div>
              <div className="support-ticket-meta"><span>Created <strong>{dateLabel(ticket.createdAt)}</strong></span><span>First response <strong>{dateLabel(ticket.firstResponseAt)}</strong></span><span>Messages <strong>{ticket.messages?.length || 0}</strong></span></div>
              <div className="support-thread" aria-live="polite">
                {(ticket.messages || []).map((item) => {
                  const fromAdmin = item.senderType === "ADMIN";
                  return <article key={item.id} className={`support-message ${fromAdmin ? "support-message-admin" : ""} ${item.isInternal ? "support-message-internal" : ""}`}>
                    <div><strong>{item.isInternal ? "Internal note" : fromAdmin ? (item.senderName || "Support team") : (item.senderName || "Requester")}</strong><time>{dateLabel(item.createdAt)}</time></div>
                    {item.isInternal && <span className="support-internal-label">Visible to admins only · not emailed</span>}
                    <p>{item.body}</p>
                  </article>;
                })}
              </div>
              <form className={`support-composer ${internalNote ? "internal" : ""}`} onSubmit={sendMessage}>
                <div className="support-composer-heading"><label htmlFor="support-admin-message">{internalNote ? "Internal note" : "Reply to requester"}</label><label className="support-internal-toggle"><input type="checkbox" checked={internalNote} onChange={(event) => setInternalNote(event.target.checked)} /> Add internal note</label></div>
                <textarea id="support-admin-message" rows={3} maxLength={5000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder={internalNote ? "Write a note for other admins…" : "Write a clear reply to the requester…"} />
                <div className="support-composer-footer"><span>{internalNote ? "This note stays private to admins." : "This reply is added to the conversation and an email is queued."}</span><button type="submit" className="primary-button" disabled={saving || !message.trim()}>{saving ? "Saving…" : internalNote ? "Add note" : "Send reply"}</button></div>
              </form>
            </>}
          </section>
        </div>
      ) : (
        <section className="support-failed-panel panel">
          <div className="support-queue-heading"><div><h2>Failed email delivery</h2><p>Emails are retried automatically first. Retry a dead-lettered email after fixing its delivery issue.</p></div><button type="button" className="refresh-button" onClick={() => setReloadVersion((value) => value + 1)} disabled={failedLoading}><span className="refresh-symbol">↻</span>Refresh</button></div>
          {failedLoading ? <div className="table-message">Loading failed emails…</div> : failedJobs.length === 0 ? <div className="support-empty"><span>✓</span><strong>No failed emails</strong><p>All support email jobs are either delivered or still within their automatic retry window.</p></div> : <div className="table-scroll"><table><thead><tr><th>REQUEST</th><th>EMAIL EVENT</th><th>ATTEMPTS</th><th>FAILED AT</th><th>LAST ERROR</th><th>ACTION</th></tr></thead><tbody>{failedJobs.map((job) => <tr key={job.id}><td><strong>{job.ticket?.ticketNumber || "Request removed"}</strong><span className="table-subline">{job.ticket?.subject || "No request subject"}</span></td><td>{String(job.eventType).replaceAll("_", " ").toLowerCase()}</td><td>{job.attempts}</td><td>{dateLabel(job.failedAt)}</td><td className="support-last-error">{job.lastError || "Delivery failed after retries."}</td><td><button type="button" className="table-action" disabled={retryingId === job.id} onClick={() => retryEmail(job)}>{retryingId === job.id ? "Queueing…" : "Retry email"}</button></td></tr>)}</tbody></table></div>}
          <div className="pagination"><span>{failedPagination.total ? `Page ${failedPagination.page} of ${failedPagination.totalPages} · ${failedPagination.total.toLocaleString()} failed emails` : "No failed email jobs"}</span><div><button type="button" disabled={failedPage <= 1 || failedLoading} onClick={() => setFailedPage((value) => Math.max(1, value - 1))}>Previous</button><button type="button" disabled={failedPage >= failedPagination.totalPages || failedLoading} onClick={() => setFailedPage((value) => value + 1)}>Next</button></div></div>
        </section>
      )}
    </section>
  );
}

function SummaryCard({ label, value, detail, icon }) {
  return <article className="support-summary-card"><span className="support-summary-icon">{icon}</span><span className="support-summary-label">{label}</span><strong>{value === undefined ? "—" : Number(value).toLocaleString()}</strong><small>{detail}</small></article>;
}
