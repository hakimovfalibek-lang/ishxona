import React from 'react';
export default function LambertiAnalyticsPanel({ operatingMode, apiBaseUrl }) {
  if (operatingMode !== 'live') return null;
  return <div className="p-4 border rounded-xl bg-white shadow-sm">Lamberti Analytics Panel</div>;
}
