"use client";

import { useEffect, useState } from "react";
import { readJson } from "../../services/adminApi.js";

function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export default function NewsletterSubscribers({ refreshSignal = 0 }) {
  const [subscribers, setSubscribers] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ page: String(page), limit: "25" });
      if (search.trim()) params.set("search", search.trim());
      setLoading(true);
      readJson(`/api/admin/newsletter/subscribers?${params}`)
        .then((result) => {
          if (!active) return;
          setSubscribers(result.data || []);
          setPagination(result.pagination || { page, limit: 25, total: 0, totalPages: 1 });
          setError("");
        })
        .catch((requestError) => { if (active) setError(requestError.message); })
        .finally(() => { if (active) setLoading(false); });
    }, search ? 180 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [page, search, refreshSignal]);

  return <>
    <div className="page-heading directory-page-heading">
      <div><p className="eyebrow">AUDIENCE</p><h1>Newsletter</h1><p>Review people who signed up for Spoken Odyssey updates.</p></div>
      <span className="directory-total">{loading ? "Loading subscribers…" : `${pagination.total.toLocaleString()} subscribers`}</span>
    </div>
    {error && <div className="notice-error" role="alert">{error}<button type="button" onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}
    <section className="panel table-panel newsletter-panel">
      <div className="panel-heading directory-heading newsletter-heading">
        <div><p className="eyebrow">SUBSCRIBER LIST</p><h2>All subscribers</h2><p className="panel-subtitle">Sorted by most recent signup. Search by name or email.</p></div>
        <label className="newsletter-search"><span>Search subscribers</span><input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Name or email address" /></label>
      </div>
      {loading ? <div className="table-message">Loading subscribers…</div>
        : subscribers.length === 0 ? <div className="table-message">{search.trim() ? "No subscribers match this search." : "No newsletter subscribers yet."}</div>
          : <div className="table-scroll"><table><thead><tr><th>NAME</th><th>EMAIL ADDRESS</th><th>DATE SUBSCRIBED</th></tr></thead><tbody>{subscribers.map((subscriber) => <tr key={subscriber.id}><td>{subscriber.fullName}</td><td className="newsletter-email">{subscriber.email}</td><td>{dateLabel(subscriber.createdAt)}</td></tr>)}</tbody></table></div>}
      {!loading && pagination.totalPages > 1 && <div className="pagination"><span>Page {pagination.page} of {pagination.totalPages} · {pagination.total.toLocaleString()} subscribers</span><div><button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>← Previous</button><button type="button" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next →</button></div></div>}
    </section>
  </>;
}
