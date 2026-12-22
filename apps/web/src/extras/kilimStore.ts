import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { Cloth } from "./kilim.logic";

export const useKilimStore = create<{ readonly cloth: Cloth }>()(
  persist(() => ({ cloth: {} as Cloth }), { name: "t3-extras:kilim:v1" }),
);
