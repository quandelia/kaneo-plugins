import { BriefcaseBusiness } from "lucide-react";
import { defineWeb } from "@kaneo/plugin-sdk/web";
import { Portfolio } from "./portfolio/Portfolio.js";
import "./web.css";

export default defineWeb({
  pages: [
    {
      id: "portfolio",
      title: "Portfolio",
      icon: BriefcaseBusiness,
      component: Portfolio,
    },
  ],
});
