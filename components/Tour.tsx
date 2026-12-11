"use client";

/**
 * Guided tour: a floating card that walks through each page, navigating as you
 * click Next and highlighting the part of the page it's talking about
 * (elements marked with data-tour="…"). Progress survives a page refresh.
 */
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { IconX } from "./Icons";

type Step = { path: string; target?: string; title: string; body: string };

export const TOUR_STEPS: Step[] = [
  {
    path: "/dashboard", target: "kpis", title: "Your money at a glance",
    body: "The dashboard pulls everything together: net worth, what came in and went out this month, and how much is left in your budgets. Every number is calculated live from your transactions.",
  },
  {
    path: "/dashboard", target: "donut", title: "See where your money goes",
    body: "Click any slice or category to filter your recent activity to it. Further down you'll find 6 months of income vs. spending, budget alerts, goal progress and a 12-month net worth outlook.",
  },
  {
    path: "/transactions", target: "add-txn", title: "Log income, expenses and transfers",
    body: "Add, edit or delete transactions here. Use Transfer for moving money between your own accounts, like paying a credit card, so it isn't counted as spending twice.",
  },
  {
    path: "/accounts", target: "accounts", title: "Accounts update themselves",
    body: "Enter each account's balance once. After that, every transaction linked to it moves the balance automatically. Credit cards show what you owe.",
  },
  {
    path: "/budgets", target: "budgets", title: "Monthly budgets",
    body: "Set a limit per category. Bars turn amber at 80% and red when you go over. The thin line shows how far through the month you are, so you can tell if you're spending too fast.",
  },
  {
    path: "/bills", target: "forgotten", title: "Bills and forgotten expenses",
    body: "Add rent, your phone plan and subscriptions once, and DollarIQ shows what's due and counts it before saying a purchase is OK. The checklist covers costs people often forget, like car registration or renter's insurance, and turns yearly costs into a small monthly set-aside.",
  },
  {
    path: "/goals", target: "whatif", title: "Goals and what-ifs",
    body: "Each goal shows how much you need per month and when you'll actually finish. Use the What if…? slider to see how cutting a category (like dining out) gets you there sooner.",
  },
  {
    path: "/evaluate", target: "evaluate", title: "Can I Buy This?",
    body: "DollarIQ's signature feature. Enter something you're thinking about buying and see its effect on your budget, account, rest-of-month cash, emergency cushion and goals — with the reasons behind the verdict.",
  },
  {
    path: "/shopping?tab=compare", target: "compare", title: "Compare prices before you buy",
    body: "Search a product to compare prices across retailers, with links to buy. DollarIQ shows the lowest price and how much you'd save versus the typical price.",
  },
  {
    path: "/shopping?tab=grocery", target: "grocery", title: "A grocery list that knows your budget",
    body: "Type what you need, like “3 bananas” or “white bread”, and pick the exact product from live Walmart and Kroger prices. The store comparison shows which store is cheapest for your whole list (add Safeway or WinCo prices yourself). Set a trip budget, check items off, then log the trip as an expense.",
  },
  {
    path: "/settings", target: "settings", title: "Make it yours",
    body: "Set your emergency-fund target, load or clear sample data, and check which live price sources are connected. That's the tour — you're ready to go!",
  },
];

type Ctx = { start: () => void; active: boolean };
const TourCtx = createContext<Ctx>({ start: () => {}, active: false });
export const useTour = () => useContext(TourCtx);
const KEY = "dollariq-tour-step";

export function TourProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(KEY);
    if (saved !== null && Number(saved) < TOUR_STEPS.length) setStep(Number(saved));
  }, []);

  const go = useCallback((i: number | null) => {
    setStep(i);
    if (i === null) window.localStorage.removeItem(KEY);
    else {
      window.localStorage.setItem(KEY, String(i));
      router.push(TOUR_STEPS[i].path);
    }
  }, [router]);

  // Highlight the step's target once it's on screen.
  useEffect(() => {
    if (step === null) return;
    const target = TOUR_STEPS[step].target;
    if (!target) return;
    let el: Element | null = null;
    let tries = 0;
    const timer = window.setInterval(() => {
      el = document.querySelector(`[data-tour="${target}"]`);
      if (el || ++tries > 40) {
        window.clearInterval(timer);
        if (el) {
          el.classList.add("tour-focus");
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    }, 100);
    return () => {
      window.clearInterval(timer);
      document.querySelectorAll(".tour-focus").forEach((n) => n.classList.remove("tour-focus"));
    };
  }, [step, pathname]);

  const s = step !== null ? TOUR_STEPS[step] : null;
  return (
    <TourCtx.Provider value={{ start: () => go(0), active: step !== null }}>
      {children}
      {s && step !== null && (
        <div className="tour-card" role="dialog" aria-label="App tour">
          <div className="row between">
            <span className="pill brand">Tour · {step + 1} of {TOUR_STEPS.length}</span>
            <button className="icon-btn" onClick={() => go(null)} aria-label="End tour"><IconX /></button>
          </div>
          <h3 className="mt-12" style={{ fontSize: 17 }}>{s.title}</h3>
          <p className="small mt-8" style={{ color: "var(--ink-2)" }}>{s.body}</p>
          <div className="tour-dots mt-12">
            {TOUR_STEPS.map((_, i) => <span key={i} className={i === step ? "on" : i < step ? "done" : ""} />)}
          </div>
          <div className="row between mt-12">
            <button className="sm ghost" onClick={() => go(null)}>Skip tour</button>
            <div className="row">
              {step > 0 && <button className="sm" onClick={() => go(step - 1)}>Back</button>}
              {step < TOUR_STEPS.length - 1
                ? <button className="sm primary" onClick={() => go(step + 1)}>Next</button>
                : <button className="sm primary" onClick={() => go(null)}>Finish</button>}
            </div>
          </div>
        </div>
      )}
    </TourCtx.Provider>
  );
}
