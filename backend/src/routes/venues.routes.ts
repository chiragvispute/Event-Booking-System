import { Router, type NextFunction, type Request, type Response } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate, requireAdmin } from "../middleware/auth.middleware.js";

const venueRouter = Router();

venueRouter.use(authenticate);

venueRouter.get(
  "/",
  requireAdmin,
  async (_request: Request, response: Response, next: NextFunction) => {
    try {
      const venues = await prisma.venue.findMany({
        select: {
          id: true,
          name: true,
          city: true,
          address: true,
          capacity: true
        },
        orderBy: [{ name: "asc" }, { city: "asc" }]
      });
      response.status(200).json(venues);
    } catch (error) {
      next(error);
    }
  }
);

export { venueRouter };
