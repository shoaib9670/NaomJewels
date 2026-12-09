import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Star, SealCheck, Trash, PencilSimple } from "@phosphor-icons/react";
import { API, authHeaders, errorMessage } from "@/lib/api";
import { useApp } from "@/lib/appContext";

const Stars = ({ value, size = 14 }) => (
  <div className="flex items-center gap-0.5 text-[#A8823E]" aria-label={`${value} out of 5 stars`}>
    {Array.from({ length: 5 }).map((_, i) => (
      <Star key={i} size={size} weight={i < Math.round(value) ? "fill" : "regular"} />
    ))}
  </div>
);

const StarInput = ({ value, onChange }) => {
  const [hover, setHover] = useState(0);
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? "s" : ""}`}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
          className="p-1 text-[#A8823E]"
          data-testid={`rating-star-${n}`}
        >
          <Star size={26} weight={n <= (hover || value) ? "fill" : "regular"} />
        </button>
      ))}
    </div>
  );
};

const PAGE = 5;

export const Reviews = ({ productId, onSummaryChange }) => {
  const { user, isAdmin, setShowAuth } = useApp();
  const [data, setData] = useState({ reviews: [], total: 0, distribution: {}, my_review: null });
  const [loading, setLoading] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ rating: 0, title: "", comment: "" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/reviews/product/${productId}`, { params: { limit }, headers: authHeaders() });
      setData(res.data);
    } catch {
      /* reviews are optional; the rest of the page still works */
    } finally {
      setLoading(false);
    }
  }, [productId, limit]);

  useEffect(() => {
    load();
  }, [load, user]);

  useEffect(() => {
    setLimit(PAGE);
    setShowForm(false);
  }, [productId]);

  const openForm = () => {
    if (!user) {
      setShowAuth(true);
      return;
    }
    const mine = data.my_review;
    setForm(mine ? { rating: mine.rating, title: mine.title || "", comment: mine.comment } : { rating: 0, title: "", comment: "" });
    setShowForm(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.rating) {
      toast.error("Please choose a star rating");
      return;
    }
    setSaving(true);
    try {
      const res = await axios.post(
        `${API}/reviews/product/${productId}`,
        { rating: form.rating, title: form.title.trim() || null, comment: form.comment.trim() },
        { headers: authHeaders() }
      );
      onSummaryChange?.({ rating: res.data.rating, reviews_count: res.data.reviews_count });
      toast.success(data.my_review ? "Review updated" : "Thanks for your review!");
      setShowForm(false);
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't save your review"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (review) => {
    if (!window.confirm("Delete this review?")) return;
    try {
      await axios.delete(`${API}/reviews/${review.id}`, { headers: authHeaders() });
      toast.success("Review deleted");
      const res = await axios.get(`${API}/products/${productId}`);
      onSummaryChange?.({ rating: res.data.product.rating, reviews_count: res.data.product.reviews_count });
      await load();
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't delete the review"));
    }
  };

  const total = data.total;
  const avg = total
    ? Object.entries(data.distribution).reduce((s, [k, v]) => s + Number(k) * v, 0) / total
    : 0;

  return (
    <section id="reviews" className="mt-12 sm:mt-16 pt-10 sm:pt-16 border-t scroll-mt-24" data-testid="reviews-section">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6 sm:mb-8">
        <div>
          <h2 className="font-display font-light text-[30px] sm:text-[40px] leading-none tracking-[-0.03em] mb-2">
            Customer Reviews
          </h2>
          {total > 0 ? (
            <div className="flex items-center gap-2 text-sm text-[#57514A]">
              <Stars value={avg} />
              <span>{avg.toFixed(1)} out of 5 · {total} {total === 1 ? "review" : "reviews"}</span>
            </div>
          ) : (
            !loading && <p className="text-sm text-[#6F685F]">No reviews yet. Share your thoughts first.</p>
          )}
        </div>
        {!showForm && (
          <button onClick={openForm} className="btn-secondary text-sm flex items-center gap-2 self-start" data-testid="write-review-btn">
            <PencilSimple size={16} />
            {data.my_review ? "Edit your review" : "Write a review"}
          </button>
        )}
      </div>

      {total > 0 && (
        <div className="max-w-sm space-y-1.5 mb-8">
          {[5, 4, 3, 2, 1].map((n) => {
            const count = data.distribution[n] || 0;
            return (
              <div key={n} className="flex items-center gap-3 text-xs text-[#6F685F]">
                <span className="w-8">{n} ★</span>
                <div className="flex-1 h-1.5 bg-[#EAE4D9] rounded-full overflow-hidden">
                  <div className="h-full bg-[#A8823E]" style={{ width: `${(count / total) * 100}%` }} />
                </div>
                <span className="w-6 text-right">{count}</span>
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <form onSubmit={submit} className="bg-[#EAE4D9] p-4 sm:p-6 mb-8 space-y-4 max-w-2xl" data-testid="review-form">
          <div>
            <p className="text-xs tracking-[0.15em] uppercase mb-1">Your rating</p>
            <StarInput value={form.rating} onChange={(rating) => setForm({ ...form, rating })} />
          </div>
          <input
            type="text"
            value={form.title}
            maxLength={100}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Title (optional)"
            className="w-full px-4 py-3 border border-[#D6CDBE] text-sm bg-[#FBF9F5]"
            aria-label="Review title"
          />
          <textarea
            value={form.comment}
            required
            minLength={3}
            maxLength={2000}
            rows={4}
            onChange={(e) => setForm({ ...form, comment: e.target.value })}
            placeholder="What did you like or dislike?"
            className="w-full px-4 py-3 border border-[#D6CDBE] text-sm bg-[#FBF9F5] resize-y"
            aria-label="Review"
            data-testid="review-comment"
          />
          <div className="flex gap-3">
            <button type="submit" disabled={saving} className="btn-primary text-sm" data-testid="submit-review-btn">
              {saving ? "Saving..." : data.my_review ? "Update Review" : "Submit Review"}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="btn-secondary text-sm">Cancel</button>
          </div>
        </form>
      )}

      <div className="divide-y">
        {data.reviews.map((r) => {
          const isMine = data.my_review?.id === r.id;
          return (
            <article key={r.id} className="py-5" data-testid={`review-${r.id}`}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <Stars value={r.rating} />
                  {r.title && <h3 className="text-sm font-medium mt-2">{r.title}</h3>}
                </div>
                {(isMine || isAdmin) && (
                  <button onClick={() => remove(r)} className="p-2 text-[#8A8379] hover:text-[#8B3A25]" aria-label="Delete review">
                    <Trash size={16} />
                  </button>
                )}
              </div>
              <p className="text-sm text-[#57514A] mt-2 leading-relaxed whitespace-pre-line">{r.comment}</p>
              <p className="text-xs text-[#8A8379] mt-3 flex items-center gap-2 flex-wrap">
                <span>{r.user_name}{isMine ? " (you)" : ""}</span>
                <span>·</span>
                <span>{new Date(r.created_at).toLocaleDateString()}</span>
                {r.verified_purchase && (
                  <span className="flex items-center gap-1 text-[#2F4A3A]">
                    <SealCheck size={14} weight="fill" /> Verified purchase
                  </span>
                )}
              </p>
            </article>
          );
        })}
      </div>

      {data.reviews.length < total && (
        <button onClick={() => setLimit(limit + PAGE)} className="btn-secondary text-sm mt-4">
          Show more reviews
        </button>
      )}
    </section>
  );
};
