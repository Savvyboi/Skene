"use client";

import { useState } from "react";

export function SurveyFormClient({
  surveyId,
  questionPrompt,
}: {
  surveyId: string;
  questionPrompt: string;
}) {
  const [npsScore, setNpsScore] = useState<number>(9);
  const [comment, setComment] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch(`/api/surveys/${encodeURIComponent(surveyId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ npsScore, comment }),
    });
    if (!res.ok) {
      setError("Lähetys epäonnistui.");
      return;
    }
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <div
        role="status"
        className="border border-seat-available/50 bg-ivory p-6 text-sm text-seat-available"
      >
        Kiitos palautteestasi! Vastauksesi näkyy välittömästi teatterin CRM-näkymässä.
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border border-rule bg-ivory p-6 space-y-5"
    >
      {error && (
        <p role="alert" className="text-sm text-burgundy">
          {error}
        </p>
      )}
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-ink">{questionPrompt}</legend>
        <div className="grid grid-cols-11 gap-1">
          {Array.from({ length: 11 }, (_, n) => (
            <button
              key={n}
              type="button"
              onClick={() => setNpsScore(n)}
              aria-pressed={npsScore === n}
              className={`py-2.5 text-xs font-mono border cursor-pointer ${
                npsScore === n
                  ? "bg-burgundy text-ivory border-burgundy font-semibold"
                  : "bg-paper text-ink border-rule hover:bg-linen"
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1">
        <label
          htmlFor="survey-comment"
          className="text-xs font-semibold uppercase tracking-wider text-graphite"
        >
          Vapaa palaute esityksestä ja käynnistä
        </label>
        <textarea
          id="survey-comment"
          rows={4}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="border border-rule bg-paper px-3 py-2 text-sm"
        />
      </div>

      <button
        type="submit"
        className="bg-burgundy hover:bg-burgundy-hover text-ivory px-5 py-2.5 text-sm font-medium cursor-pointer"
      >
        Lähetä palaute
      </button>
    </form>
  );
}
