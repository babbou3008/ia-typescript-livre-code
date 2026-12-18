import { z } from "zod";
import {
  allocation, benchmarkSeries, BENCHMARK, cashAt, maxDrawdown, portfolioSeries, twr, valuePortfolio,
} from "./finance.ts";
import type { Repo } from "./repo.ts";

const isoDate = z.iso.date().describe("Date au format YYYY-MM-DD");

// The tools, defined once in a neutral form (name, description, input schema, function):
// the agent loop, an MCP server or an SDK can all adapt them. Read-only: the numbers come from finance.ts.
export type PortfolioTool = { name: string; description: string; input: z.ZodObject; run: (args: any) => Promise<unknown> };

function def<S extends z.ZodObject>(name: string, description: string, input: S, run: (args: z.infer<S>) => Promise<unknown>): PortfolioTool {
  return { name, description, input, run };
}

export function portfolioTools(repo: Repo): PortfolioTool[] {
  // Only the user's own portfolios: the equivalent of the database access rules in the real project.
  async function load(id: string, from: string, to: string) {
    if (!(await repo.listPortfolios()).some((p) => p.id === id)) throw new Error(`Portefeuille inconnu : ${id}`);
    const [transactions, flows] = await Promise.all([repo.getTransactions(id), repo.getCashFlows(id)]);
    const isins = [...new Set([...transactions.map((t) => t.isin), BENCHMARK])];
    const earliest = new Date(Date.parse(from) - 7 * 86_400_000).toISOString().slice(0, 10);
    return { transactions, flows, prices: await repo.getPrices(isins, earliest, to) };
  }
  return [
    def("list_portfolios", "Liste les portefeuilles de l'utilisateur (identifiant et nom). À appeler d'abord pour obtenir un portfolio_id.",
      z.object({}), async () => repo.listPortfolios()),
    def("get_valuation", "Valorise un portefeuille à une date : valeur totale (titres + trésorerie) et détail par ligne.",
      z.object({ portfolio_id: z.uuid(), date: isoDate }), async ({ portfolio_id, date }) => {
        const { transactions, flows, prices } = await load(portfolio_id, date, date);
        const v = valuePortfolio(transactions, prices, date);
        const cash = cashAt(transactions, flows, date);
        return {
          date, total_eur: v.total.add(cash).toFixed(2), cash_eur: cash.toFixed(2),
          lines: v.lines.map((l) => ({ isin: l.isin, quantity: l.quantity.toString(), price: l.price.toFixed(2), value_eur: l.value.toFixed(2) })),
        };
      }),
    def("get_performance", "Performance entre deux dates, versements neutralisés : rendement TWR, rendement de l'indice de référence, " +
      "max drawdown. Fractions : 0.05 = 5 %.",
      z.object({ portfolio_id: z.uuid(), from: isoDate, to: isoDate }), async ({ portfolio_id, from, to }) => {
        const { transactions, flows, prices } = await load(portfolio_id, from, to);
        const points = portfolioSeries(transactions, flows, prices, from, to);
        if (points.length < 2) throw new Error(`Pas assez de jours cotés entre ${from} et ${to}`);
        const bench = benchmarkSeries(prices, points[0].date, points.at(-1)!.date);
        return {
          from: points[0].date, to: points.at(-1)!.date, days: points.length,
          twr: twr(points).toFixed(6), benchmark_twr: twr(bench).toFixed(6), max_drawdown: maxDrawdown(points).toFixed(6),
        };
      }),
    def("get_allocation", "Répartition d'un portefeuille à une date : poids de chaque ligne et de chaque classe d'actifs. Poids en fraction.",
      z.object({ portfolio_id: z.uuid(), date: isoDate }), async ({ portfolio_id, date }) => {
        const { transactions, flows, prices } = await load(portfolio_id, date, date);
        const a = allocation(valuePortfolio(transactions, prices, date).lines, cashAt(transactions, flows, date), await repo.getInstruments());
        const fmt = (w: { label: string; value: { toFixed(n: number): string }; weight: { toFixed(n: number): string } }) =>
          ({ label: w.label, value_eur: w.value.toFixed(2), weight: w.weight.toFixed(4) });
        return { date, total_eur: a.total.toFixed(2), by_line: a.byLine.map(fmt), by_class: a.byClass.map(fmt) };
      }),
  ];
}
