import { useState, type ChangeEvent, type FormEvent } from "react";

export interface SearchFilters {
  name: string;
  venue: string;
  category: string;
  startDate: string;
  endDate: string;
  minPrice: string;
  maxPrice: string;
}

const emptyFilters: SearchFilters = {
  name: "",
  venue: "",
  category: "",
  startDate: "",
  endDate: "",
  minPrice: "",
  maxPrice: ""
};

interface SearchFilterBarProps {
  onSearch: (filters: SearchFilters) => void;
  onReset: () => void;
}

export default function SearchFilterBar({
  onSearch,
  onReset
}: SearchFilterBarProps) {
  const [filters, setFilters] = useState<SearchFilters>(emptyFilters);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSearch(filters);
  };

  const handleReset = () => {
    setFilters(emptyFilters);
    onReset();
  };

  const inputClassName =
    "w-full rounded-lg border border-white/10 bg-bg-elevated px-3 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/30";
  const labelClassName = "mb-1.5 block text-xs font-medium text-zinc-400";

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-white/10 bg-bg-surface p-4 sm:p-5"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="filter-name" className={labelClassName}>
            Event name
          </label>
          <input
            id="filter-name"
            name="name"
            type="search"
            value={filters.name}
            onChange={handleChange}
            placeholder="Search events"
            className={inputClassName}
          />
        </div>

        <div>
          <label htmlFor="filter-venue" className={labelClassName}>
            Venue
          </label>
          <input
            id="filter-venue"
            name="venue"
            type="search"
            value={filters.venue}
            onChange={handleChange}
            placeholder="Search venues"
            className={inputClassName}
          />
        </div>

        <div>
          <label htmlFor="filter-category" className={labelClassName}>
            Category
          </label>
          <input
            id="filter-category"
            name="category"
            type="search"
            value={filters.category}
            onChange={handleChange}
            placeholder="Search categories"
            className={inputClassName}
          />
        </div>

        <div>
          <label htmlFor="filter-min-price" className={labelClassName}>
            Minimum price (₹)
          </label>
          <input
            id="filter-min-price"
            name="minPrice"
            type="number"
            min="0"
            max="21474836.47"
            step="0.01"
            inputMode="decimal"
            value={filters.minPrice}
            onChange={handleChange}
            placeholder="0.00"
            className={inputClassName}
          />
        </div>

        <div>
          <label htmlFor="filter-max-price" className={labelClassName}>
            Maximum price (₹)
          </label>
          <input
            id="filter-max-price"
            name="maxPrice"
            type="number"
            min="0"
            max="21474836.47"
            step="0.01"
            inputMode="decimal"
            value={filters.maxPrice}
            onChange={handleChange}
            placeholder="Any"
            className={inputClassName}
          />
        </div>

        <div>
          <label htmlFor="filter-start-date" className={labelClassName}>
            From date
          </label>
          <input
            id="filter-start-date"
            name="startDate"
            type="date"
            value={filters.startDate}
            onChange={handleChange}
            className={inputClassName}
          />
        </div>

        <div>
          <label htmlFor="filter-end-date" className={labelClassName}>
            To date
          </label>
          <input
            id="filter-end-date"
            name="endDate"
            type="date"
            value={filters.endDate}
            onChange={handleChange}
            className={inputClassName}
          />
        </div>

        <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-1">
          <button
            type="submit"
            className="flex-1 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 active:bg-brand-800"
          >
            Search
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="flex-1 rounded-lg border border-white/10 px-3 py-2.5 text-sm font-semibold text-zinc-300 transition hover:bg-bg-elevated hover:text-white"
          >
            Reset Filters
          </button>
        </div>
      </div>
    </form>
  );
}
