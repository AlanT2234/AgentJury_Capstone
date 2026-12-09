import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppealDialog } from "@/components/jobs/AppealDialog";
import { createSeedData } from "@/services/mock/seedData";

describe("AppealDialog", () => {
  it("displays the 10% bond amount, forfeiture rule, and calls onConfirm", () => {
    const { jobs } = createSeedData(1_700_000_000_000);
    const job = { ...jobs[6], ruling: "Split" as const }; // 1,800 USDC -> 180 USDC bond
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <AppealDialog
        open={true}
        job={job}
        actorRole="provider"
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText("180.00 USDC")).toBeInTheDocument();
    expect(
      screen.getByText(/refunded if the ruling changes, otherwise forfeited to the other side/i)
    ).toBeInTheDocument();

    // Submitting without a valid reason shows validation alert and blocks onConfirm
    fireEvent.click(screen.getByRole("button", { name: /Post 180\.00 USDC bond as Provider/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid reason/i);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Reason for appeal/i), {
      target: { value: "All tests passed and requirements were met." },
    });
    fireEvent.change(screen.getByLabelText(/Supplemental test/i), {
      target: { value: "CI run: 24/24 passed." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Post 180\.00 USDC bond as Provider/i }));
    expect(onConfirm).toHaveBeenCalledWith(
      "All tests passed and requirements were met.",
      "CI run: 24/24 passed."
    );
  });
});
