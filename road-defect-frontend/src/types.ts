export type PredictionResponse = {
  success: boolean;
  filename: string;
  prediction: string;
  confidence: number;
  probabilities: Record<string, number>;
};

export type ScanRecord = PredictionResponse & {
  id: string;
  createdAt: string;
};
