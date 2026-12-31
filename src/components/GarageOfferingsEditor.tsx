import { ExternalLink } from 'lucide-react';
import { GarageOfferings, LoyaltyProgram, CountedList, safeLink } from '../lib/garageOfferings';

interface GarageOfferingsEditorProps {
  offerings: GarageOfferings;
  onChange: (next: GarageOfferings) => void;
}

const CountedListEditor = ({
  label,
  placeholder,
  list,
  onChange
}: {
  label: string;
  placeholder: string;
  list?: CountedList;
  onChange: (next: CountedList) => void;
}) => {
  const items = list?.items || [];
  const count = list?.count || 0;

  return (
    <div className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
      <div className="flex items-center gap-3 mb-2">
        <input
          type="checkbox"
          checked={count > 0 || items.length > 0}
          onChange={(e) => {
            onChange(e.target.checked ? { count: 0, items: [''] } : {});
          }}
          className="w-4 h-4"
        />
        <span className="text-sm font-medium text-gray-700">{label}</span>
      </div>
      {(count > 0 || items.length > 0) && (
        <div className="ml-7 space-y-2">
          <div>
            <label className="block text-xs text-gray-500 mb-1">How many different {label.toLowerCase()} do you offer?</label>
            <input
              type="number"
              min={0}
              placeholder="Number"
              value={count || ''}
              onChange={(e) => onChange({ ...list, count: Math.max(0, parseInt(e.target.value) || 0), items: items })}
              className="w-28 border border-gray-300 rounded px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">List them (one per line)</label>
            <textarea
              rows={3}
              placeholder={placeholder}
              value={items.join('\n')}
              onChange={(e) => onChange({ ...list, count: count, items: e.target.value.split('\n') })}
              className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default function GarageOfferingsEditor({ offerings, onChange }: GarageOfferingsEditorProps) {
  const set = (patch: Partial<GarageOfferings>) => onChange({ ...offerings, ...patch });

  const loyaltyPrograms = offerings.loyalty_programs || [];

  const updateProgram = (index: number, patch: Partial<LoyaltyProgram>) => {
    set({
      loyalty_programs: loyaltyPrograms.map((p, i) => (i === index ? { ...p, ...patch } : p))
    });
  };

  return (
    <div className="space-y-4">
      {/* Food & Beverages */}
      <div>
        <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-2">Food &amp; Beverages</h4>
        <div className="space-y-2">
          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.convenience_shop || false}
              onChange={(e) => set({ convenience_shop: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">Convenience Shop</span>
          </div>

          <div className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <div className="flex items-center gap-3 mb-2">
              <input
                type="checkbox"
                checked={offerings.branded_convenience_store?.enabled || false}
                onChange={(e) =>
                  set({
                    branded_convenience_store: e.target.checked
                      ? { enabled: true, name: offerings.branded_convenience_store?.name || '' }
                      : undefined
                  })
                }
                className="w-4 h-4"
              />
              <span className="text-sm font-medium text-gray-700">Branded Convenience Store</span>
            </div>
            {offerings.branded_convenience_store?.enabled && (
              <input
                type="text"
                placeholder="Enter brand name"
                value={offerings.branded_convenience_store.name}
                onChange={(e) => set({ branded_convenience_store: { enabled: true, name: e.target.value } })}
                className="w-full ml-7 border border-gray-300 rounded px-3 py-1.5 text-sm"
              />
            )}
          </div>

          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.takeaways || false}
              onChange={(e) => set({ takeaways: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">Takeaways</span>
          </div>

          <div className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <div className="flex items-center gap-3 mb-2">
              <input
                type="checkbox"
                checked={offerings.branded_takeaways?.enabled || false}
                onChange={(e) =>
                  set({
                    branded_takeaways: e.target.checked
                      ? { enabled: true, name: offerings.branded_takeaways?.name || '' }
                      : undefined
                  })
                }
                className="w-4 h-4"
              />
              <span className="text-sm font-medium text-gray-700">Branded Takeaways</span>
            </div>
            {offerings.branded_takeaways?.enabled && (
              <input
                type="text"
                placeholder="Enter brand name"
                value={offerings.branded_takeaways.name}
                onChange={(e) => set({ branded_takeaways: { enabled: true, name: e.target.value } })}
                className="w-full ml-7 border border-gray-300 rounded px-3 py-1.5 text-sm"
              />
            )}
          </div>

          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.bakery || false}
              onChange={(e) => set({ bakery: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">Bakery</span>
          </div>

          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.coffee_bean_to_cup || false}
              onChange={(e) => set({ coffee_bean_to_cup: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">Coffee Bean to Cup</span>
          </div>

          <CountedListEditor
            label="Specialty Offerings"
            placeholder="e.g. Fresh sandwiches&#10;Slush puppies&#10;Local biltong"
            list={offerings.specialty_offerings}
            onChange={(next) => set({ specialty_offerings: next })}
          />
        </div>
      </div>

      {/* Toilet Facilities */}
      <div>
        <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-2">Toilet Facilities</h4>
        <div className="space-y-2">
          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.free_toilets || false}
              onChange={(e) => set({ free_toilets: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">Free Toilets</span>
          </div>

          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.disability_facilities || false}
              onChange={(e) => set({ disability_facilities: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">Disability Facilities</span>
          </div>

          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.baby_change_facilities || false}
              onChange={(e) => set({ baby_change_facilities: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">Baby Change Facilities</span>
          </div>
        </div>
      </div>

      {/* Other Facilities */}
      <div>
        <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-2">Other Facilities</h4>
        <div className="space-y-2">
          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.atm || false}
              onChange={(e) => set({ atm: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">ATM</span>
          </div>

          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.carwash || false}
              onChange={(e) => set({ carwash: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">Carwash</span>
          </div>

          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.lpg_gas_exchange || false}
              onChange={(e) => set({ lpg_gas_exchange: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">LPG Gas Exchange</span>
          </div>

          <div className="flex items-center gap-3 p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
            <input
              type="checkbox"
              checked={offerings.paraffin || false}
              onChange={(e) => set({ paraffin: e.target.checked })}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-700">Paraffin</span>
          </div>

          <CountedListEditor
            label="Other Facilities"
            placeholder="e.g. Truck stop&#10;Play area&#10;Butchery"
            list={offerings.other_facilities}
            onChange={(next) => set({ other_facilities: next })}
          />
        </div>
      </div>

      {/* Loyalty */}
      <div>
        <h4 className="text-sm font-bold text-gray-900 uppercase tracking-wide mb-2">Loyalty</h4>
        <div className="space-y-2">
          {loyaltyPrograms.map((program, index) => (
            <div key={index} className="p-3 border border-gray-200 rounded-lg hover:bg-gray-50">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-sm font-medium text-gray-700">Loyalty Program {index + 1}</span>
                <button
                  type="button"
                  onClick={() =>
                    set({ loyalty_programs: loyaltyPrograms.filter((_, i) => i !== index) })
                  }
                  className="text-xs text-red-600 hover:text-red-800"
                >
                  Remove
                </button>
              </div>
              <div className="space-y-2">
                <input
                  type="text"
                  placeholder="Program name (e.g. eBucks, Smart Shopper, TotalEnergies Club)"
                  value={program.name}
                  onChange={(e) => updateProgram(index, { name: e.target.value })}
                  className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
                />
                <input
                  type="url"
                  placeholder="Link to how the program works / register (https://...)"
                  value={program.info_link || ''}
                  onChange={(e) => updateProgram(index, { info_link: e.target.value })}
                  className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
                />
                {safeLink(program.info_link) && (
                  <a
                    href={safeLink(program.info_link)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open website
                  </a>
                )}
                <textarea
                  rows={3}
                  placeholder="How it works — e.g. Bus drivers get R30 free spend in the shop when stopping with a bus and passengers get off and spend in the shop"
                  value={program.description || ''}
                  onChange={(e) => updateProgram(index, { description: e.target.value })}
                  className="w-full border border-gray-300 rounded px-3 py-1.5 text-sm"
                />
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => set({ loyalty_programs: [...loyaltyPrograms, { name: '' }] })}
            className="w-full p-3 border border-dashed border-gray-300 rounded-lg text-sm text-gray-600 hover:bg-gray-50 hover:border-gray-400 transition-colors"
          >
            + Add Loyalty Program
          </button>
        </div>
      </div>
    </div>
  );
}
