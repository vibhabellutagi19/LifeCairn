// A pass-through layout, so revalidatePath("/year-board", "layout") refreshes
// the board, its week planner pages and the recap in one call.
export default function YearBoardLayout({ children }: { children: React.ReactNode }) {
  return children;
}
