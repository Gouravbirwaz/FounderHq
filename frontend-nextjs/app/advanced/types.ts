export interface GrillerPersona {
  id: string;
  name: string;
  title: string;
  firm: string;
  avatar: string;
  style: string;
  bio: string;
  initialMessage: string;
}

export interface GrillerMessage {
  sender: "founder" | "vc";
  text: string;
  timestamp: string;
}

export interface GrillerRating {
  marketScore: number;
  productScore: number;
  financialScore: number;
  teamScore: number;
  overallScore: number;
  diagnosticFeedback: string;
}

export interface TermSheet {
  capitalCommitted: string;
  securitiesClass: string;
  valuation: string;
  equityAllotment: string;
  covenants: string[];
}

export interface GrillerSession {
  personaId: string;
  currentRound: number;
  messages: GrillerMessage[];
  lastScores: GrillerRating;
  isComplete: boolean;
  termSheet: TermSheet | null;
}
