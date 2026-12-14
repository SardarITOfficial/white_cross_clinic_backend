import { Request, Response, NextFunction } from "express";
import AppError from "../../shared/utils/AppError.js";
import sendResponse from "../../shared/utils/response.js";
import type { AccountStatus } from "../../../generated/prisma/client.js";
import type { AuthenticatedUser } from "../auth/authTypes.js";
import * as patientService from "./patientService.js";

type Handler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => Promise<void>;

const currentUser = (req: Request): AuthenticatedUser => {
  if (!req.user) {
    throw new AppError("Unauthorized", 401);
  }
  return req.user;
};

const toBoundedInt = (value: unknown, fallback: number, max: number): number =>
  Math.min(
    Math.max(parseInt(String(value ?? fallback), 10) || fallback, 1),
    max,
  );

const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

export const getMe: Handler = async (req, res, next) => {
  try {
    const patient = await patientService.getOwnProfile(currentUser(req).id);
    sendResponse(res, 200, true, "Profile fetched successfully", patient);
  } catch (error) {
    next(error);
  }
};

export const updateMe: Handler = async (req, res, next) => {
  try {
    const patient = await patientService.updateOwnProfile(
      currentUser(req).id,
      req.body,
    );
    sendResponse(res, 200, true, "Profile updated successfully", patient);
  } catch (error) {
    next(error);
  }
};

export const listMyAddresses: Handler = async (req, res, next) => {
  try {
    const addresses = await patientService.listOwnAddresses(currentUser(req).id);
    sendResponse(res, 200, true, "Addresses fetched successfully", addresses);
  } catch (error) {
    next(error);
  }
};

export const addMyAddress: Handler = async (req, res, next) => {
  try {
    const address = await patientService.addAddress(
      currentUser(req).id,
      req.body,
    );
    sendResponse(res, 201, true, "Address added successfully", address);
  } catch (error) {
    next(error);
  }
};

export const updateMyAddress: Handler = async (req, res, next) => {
  try {
    const address = await patientService.updateAddress(
      currentUser(req).id,
      req.params.id as string,
      req.body,
    );
    sendResponse(res, 200, true, "Address updated successfully", address);
  } catch (error) {
    next(error);
  }
};

export const deleteMyAddress: Handler = async (req, res, next) => {
  try {
    await patientService.deleteAddress(
      currentUser(req).id,
      req.params.id as string,
    );
    sendResponse(res, 200, true, "Address deleted successfully");
  } catch (error) {
    next(error);
  }
};

export const listPatients: Handler = async (req, res, next) => {
  try {
    const result = await patientService.listPatients({
      page: toBoundedInt(req.query.page, 1, 1_000_000),
      limit: toBoundedInt(req.query.limit, 20, 50),
      search: optionalString(req.query.search),
      status: optionalString(req.query.status),
    });
    sendResponse(res, 200, true, "Patients fetched successfully", result);
  } catch (error) {
    next(error);
  }
};

export const getPatient: Handler = async (req, res, next) => {
  try {
    const patient = await patientService.getPatient(
      req.params.id as string,
      currentUser(req),
    );
    sendResponse(res, 200, true, "Patient fetched successfully", patient);
  } catch (error) {
    next(error);
  }
};

export const updatePatient: Handler = async (req, res, next) => {
  try {
    const patient = await patientService.updatePatient(
      req.params.id as string,
      req.body,
      currentUser(req),
    );
    sendResponse(res, 200, true, "Patient updated successfully", patient);
  } catch (error) {
    next(error);
  }
};

export const changeStatus: Handler = async (req, res, next) => {
  try {
    const result = await patientService.changeStatus(
      req.params.id as string,
      req.body.status as AccountStatus,
    );
    sendResponse(res, 200, true, "Patient status updated successfully", result);
  } catch (error) {
    next(error);
  }
};