import { ExternalLink } from 'lucide-react';
import { GarageOfferings, getOfferingGroups } from '../lib/garageOfferings';

interface GarageOfferingsDisplayProps {
  offerings?: GarageOfferings;
}

export default function GarageOfferingsDisplay({ offerings }: GarageOfferingsDisplayProps) {
  const groups = getOfferingGroups(offerings);
  if (groups.length === 0) return null;

  return (
    <div className="space-y-3">
      {groups.map(group => (
        <div key={group.heading}>
          <div className="text-sm font-semibold text-gray-900 mb-1">{group.heading}</div>
          <div className="space-y-1.5">
            {group.rows.map((row, i) => (
              <div key={i} className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2 text-gray-700 flex-wrap">
                  <div className="w-1.5 h-1.5 bg-blue-600 rounded-full flex-shrink-0"></div>
                  <span className="text-sm">{row.label}</span>
                  {row.link && (
                    <a
                      href={row.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      How it works
                    </a>
                  )}
                </div>
                {row.detail && (
                  <span className="text-xs text-gray-600 italic ml-4">{row.detail}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
