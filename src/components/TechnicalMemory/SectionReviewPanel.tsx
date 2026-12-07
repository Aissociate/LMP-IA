import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert, ChevronDown, HelpCircle } from 'lucide-react';
import { PieceReview } from '../../types';

interface SectionReviewPanelProps {
  review?: PieceReview | null;
  sources?: string[] | null;
}

/** Verdict du contrôleur de conformité sur une section, avec les points à confirmer et les sources. */
export const SectionReviewPanel: React.FC<SectionReviewPanelProps> = ({ review, sources }) => {
  const [open, setOpen] = useState(true);
  const hasSources = (sources || []).length > 0;
  if (!review && !hasSources) return null;

  const reserves = review?.verdict === 'reserves';
  const hasDetails = !!review && (review.issues.length > 0 || review.points_a_confirmer.length > 0) || hasSources;

  return (
    <div className={`mx-4 mt-3 rounded-lg border flex-shrink-0 ${reserves ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
      <button onClick={() => setOpen(v => !v)} className="w-full flex items-center gap-3 px-4 py-2.5 text-left text-sm">
        {reserves ? <ShieldAlert className="w-5 h-5 text-amber-600 flex-shrink-0" /> : <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0" />}
        <span className="font-semibold text-gray-900">
          {!review ? 'Section non contrôlée' : reserves ? 'Contrôle de conformité : des réserves subsistent' : 'Contrôle de conformité : section conforme'}
        </span>
        {review && (
          <span className="text-gray-600 truncate">
            {review.score}/100
            {review.corrections > 0 ? ' · corrigée après un premier contrôle' : ''}
            {review.points_a_confirmer.length > 0 ? ` · ${review.points_a_confirmer.length} point(s) à confirmer` : ''}
          </span>
        )}
        {hasDetails && <ChevronDown className={`w-4 h-4 ml-auto text-gray-500 flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />}
      </button>

      {open && hasDetails && (
        <div className="px-4 pb-3 space-y-3 text-sm max-h-56 overflow-y-auto">
          {review && review.issues.length > 0 && (
            <ul className="space-y-2">
              {review.issues.map((issue, n) => (
                <li key={n} className="rounded-lg bg-white border border-gray-200 p-3">
                  <span className={`text-xs font-semibold uppercase mr-2 ${issue.gravite === 'mineur' ? 'text-gray-500' : issue.gravite === 'important' ? 'text-amber-600' : 'text-red-600'}`}>{issue.gravite}</span>
                  <span className="text-gray-900">{issue.probleme}</span>
                  {issue.passage && <span className="block text-gray-500 mt-1 italic">« {issue.passage} »</span>}
                  {issue.correction && <span className="block text-gray-700 mt-1">À faire : {issue.correction}</span>}
                </li>
              ))}
            </ul>
          )}
          {review && review.points_a_confirmer.length > 0 && (
            <div>
              <p className="font-medium text-gray-900 flex items-center gap-2"><HelpCircle className="w-4 h-4" /> À confirmer ou compléter par vos soins</p>
              <ul className="mt-1 list-disc pl-6 text-gray-800 space-y-0.5">
                {review.points_a_confirmer.map(point => <li key={point}>{point}</li>)}
              </ul>
            </div>
          )}
          {hasSources && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-gray-600 mr-1">Sources fournies au rédacteur :</span>
              {sources!.map(title => (
                <span key={title} className="text-xs px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-700">{title}</span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
