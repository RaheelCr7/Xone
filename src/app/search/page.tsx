import Link from "next/link";
import { requireUser } from "@/lib/auth";
import Card from "@/components/ui/Card";
import { normalizeQuery, searchEverything } from "@/lib/search";

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
   const user = await requireUser();
   const { q } = await searchParams;
   const query = normalizeQuery(q);
   const results = await searchEverything(user, query);
   const total = results.people.length + results.projects.length + results.requests.length;
   const group = (title: string, items: SearchResultsGroup) => items.length > 0 && (
      <Card className="mt-4" key={title}>
         <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-400">{title}</h2>
         <ul className="mt-2 divide-y divide-slate-100">
            {items.map((item) => (
               <li key={item.href} className="py-2.5 text-sm">
                  <Link href={item.href} className="font-medium text-sky-700 hover:text-sky-900">{item.name}</Link>
                  {item.detail && <span className="text-slate-500"> &middot; {item.detail}</span>}
               </li>
            ))}
         </ul>
      </Card>
   );

   return (
      <div className="mx-auto max-w-3xl px-6 py-8">
         <h1 className="text-3xl font-bold text-[#16213e]">Search</h1>
         <form action="/search" className="mt-4 flex gap-2">
            <input name="q" defaultValue={query} autoFocus placeholder="People, projects, requests…" className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-sky-400 focus:outline-none" data-testid="search-input" />
            <button type="submit" className="rounded-xl bg-[#16213e] px-4 py-2 text-sm font-medium text-white">Search</button>
         </form>
         <p className="mt-1 text-xs text-slate-400">Results only include things you are allowed to open.</p>
         {query.length < 2 && <p className="mt-6 text-sm text-slate-500" data-testid="search-hint">Type at least two letters of a name, project or request number.</p>}
         {query.length >= 2 && total === 0 && <Card className="mt-6"><p className="text-sm text-slate-500" data-testid="search-empty">Nothing matches &ldquo;{query}&rdquo; in the areas you can see.</p></Card>}
         {group("People", results.people)}
         {group("Projects", results.projects)}
         {group("Resource requests", results.requests)}
      </div>
   );
}

type SearchResultsGroup = { name: string; detail: string; href: string }[];
