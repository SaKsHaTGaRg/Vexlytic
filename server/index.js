import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import creatorsRouter from "./routes/creators.js";
import executionsRouter from "./routes/executions.js";
import invoicesRouter from "./routes/invoices.js";
import authRouter, { ensureAdminAccount } from "./routes/auth.js";
import { requireAuth , requireAdmin } from "./middleware/authMiddleware.js";
import { seedCategories } from "./services/seedCategories.js";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/creators", requireAuth, creatorsRouter);
app.use("/api/executions", requireAuth, requireAdmin, executionsRouter);
app.use("/api/invoices", requireAuth, requireAdmin, invoicesRouter);

mongoose
  .connect(process.env.MONGODB_URI)
  .then(async () => {
    await ensureAdminAccount();
    await seedCategories();
    console.log("Connected to MongoDB, ensured admin & seeded categories");
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("MongoDB connection error:", err.message);
    process.exit(1);
  });