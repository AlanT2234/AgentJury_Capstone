import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JurorCard } from "@/components/jobs/JurorCard";
import type { Verdict } from "@/services/types";

describe("JurorCard", () => {
  it("renders sealed state with shortened commitment hash", () => {
    const verdict: Verdict = {
      jurorId: "j-1",
      vendor: "Anthropic",
      model: "Claude Sonnet",
      version: "4.5",
      round: 1,
      state: "sealed",
      commitment: "0x1234567890abcdef1234567890abcdef",
    };
    render(<JurorCard verdict={verdict} />);
    expect(screen.getByText("Anthropic")).toBeInTheDocument();
    expect(screen.getByText(/Sealed · 0x1234…cdef/)).toBeInTheDocument();
  });

  it("renders did-not-reveal excluded state", () => {
    const verdict: Verdict = {
      jurorId: "j-2",
      vendor: "Cohere",
      model: "Command A",
      version: "03-2025",
      round: 2,
      state: "no_reveal",
    };
    render(<JurorCard verdict={verdict} />);
    expect(screen.getByText("Did not reveal (excluded)")).toBeInTheDocument();
  });

  it("renders revealed outcome, confidence, cited clauses, and expandable rationale", () => {
    const verdict: Verdict = {
      jurorId: "j-3",
      vendor: "OpenAI",
      model: "GPT-4o",
      version: "2024-11",
      round: 1,
      state: "revealed",
      outcome: "Split",
      confidence: 0.78,
      citedClauses: [2, 3],
      rationale: "Partial compliance on clause 3 warrants a 50/50 split.",
    };
    render(<JurorCard verdict={verdict} />);
    expect(screen.getByText("Split (50 / 50)")).toBeInTheDocument();
    expect(screen.getByText("78%")).toBeInTheDocument();
    expect(screen.getByText("#2")).toBeInTheDocument();
    expect(screen.queryByText(/Partial compliance/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Read rationale/i }));
    expect(screen.getByText(/Partial compliance/)).toBeInTheDocument();
  });
});
