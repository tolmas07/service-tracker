import { useState } from 'react';
import { Route, Receipt } from 'lucide-react';
import { ManualTripForm } from './ManualTripForm';
import { ExpensesPage } from './ExpensesPage';

export function TripsHubPage() {
  const [tab, setTab] = useState<'mileage' | 'expenses'>('mileage');

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gray-50">
      <div className="bg-white border-b border-gray-200 px-4 py-2 shrink-0">
        <div className="max-w-3xl mx-auto flex bg-gray-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setTab('mileage')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              tab === 'mileage'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Route size={14} />
            Пробег и поездки
          </button>
          <button
            type="button"
            onClick={() => setTab('expenses')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              tab === 'expenses'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            <Receipt size={14} />
            Чеки (отель / еда)
          </button>
        </div>
      </div>

      {tab === 'mileage' ? <ManualTripForm /> : <ExpensesPage />}
    </div>
  );
}
