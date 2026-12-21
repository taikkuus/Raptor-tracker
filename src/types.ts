export interface Sighting {
  id: string;
  tripId: string;
  timestamp: number;
  locationStatus: 'pending' | 'success' | 'error';
  lat?: number;
  lng?: number;
  accuracy?: number;
  locationError?: string;
}
