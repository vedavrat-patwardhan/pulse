"use server";

import { runAction } from "@/lib/run-action";
import {
  addMeasurement,
  addMetric,
  compareMeasurements,
  confirmPhoto,
  createPhotoUpload,
  deleteMeasurement,
  deleteMetric,
  deletePhoto,
  getMetricSeries,
  listPhotos,
  updateMeasurement,
  updateMetric,
  type AddMeasurementInput,
  type AddMetricInput,
  type CompareMeasurementsInput,
  type ConfirmPhotoInput,
  type CreatePhotoUploadInput,
  type MetricSeriesInput,
  type RefInput,
  type UpdateMeasurementInput,
  type UpdateMetricInput,
} from "@/modules/metrics";

const PATHS = ["/me/body", "/today"] as const;

// Mutations: revalidate the body page (and Today, which shows the latest figures).
export async function addMetricAction(input: AddMetricInput) {
  return runAction(PATHS, (ctx) => addMetric(ctx, input));
}
export async function updateMetricAction(input: UpdateMetricInput) {
  return runAction(PATHS, (ctx) => updateMetric(ctx, input));
}
export async function deleteMetricAction(input: RefInput) {
  return runAction(PATHS, (ctx) => deleteMetric(ctx, input));
}
export async function addMeasurementAction(input: AddMeasurementInput) {
  return runAction(PATHS, (ctx) => addMeasurement(ctx, input));
}
export async function updateMeasurementAction(input: UpdateMeasurementInput) {
  return runAction(PATHS, (ctx) => updateMeasurement(ctx, input));
}
export async function deleteMeasurementAction(input: RefInput) {
  return runAction(PATHS, (ctx) => deleteMeasurement(ctx, input));
}

// Photos: step 1 issues a signed upload URL (the secret key stays here), step 2 activates the row.
export async function createPhotoUploadAction(input: CreatePhotoUploadInput) {
  return runAction([], (ctx) => createPhotoUpload(ctx, input));
}
export async function confirmPhotoAction(input: ConfirmPhotoInput) {
  return runAction(PATHS, (ctx) => confirmPhoto(ctx, input));
}
export async function deletePhotoAction(input: RefInput) {
  return runAction(PATHS, (ctx) => deletePhoto(ctx, input));
}

// Reads on demand (no revalidation).
export async function getSeriesAction(input: MetricSeriesInput) {
  return runAction([], (ctx) => getMetricSeries(ctx, input));
}
export async function compareAction(input: CompareMeasurementsInput) {
  return runAction([], (ctx) => compareMeasurements(ctx, input));
}
export async function listPhotosAction() {
  return runAction([], (ctx) => listPhotos(ctx));
}
