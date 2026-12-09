import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusChip } from "@/components/ui/Badges";

describe("StatusChip", () => {
  it("renders status labels clearly alongside icons", () => {
    render(<StatusChip status="Delivered" />);
    expect(screen.getByText("In Review")).toBeInTheDocument();
  });

  it("shows Arbiter Review when Revealing at round 3", () => {
    render(<StatusChip status="Revealing" round={3} />);
    expect(screen.getByText("Arbiter Review")).toBeInTheDocument();
  });

  it("shows Round 2 Appeal when Revealing at round 2", () => {
    render(<StatusChip status="Revealing" round={2} />);
    expect(screen.getByText("Round 2 Appeal")).toBeInTheDocument();
  });
});
