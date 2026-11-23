import React from 'react';
import { X, Github, Cpu, Moon, CheckCircle2, AlertCircle } from 'lucide-react';

interface InfoModalProps {
  open: boolean;
  onClose: () => void;
}

const COMPETITORS = [
  {
    repo: 'sinergise/eo-browser3',
    name: 'Sentinel Hub EO Browser',
    notes: 'Gold-standard UX for satellite discovery, presets, and swipe comparison; requires Sentinel Hub account & focuses on daytime L2.',
  },
  {
    repo: 'Esri/imagery-exploration-apps',
    name: 'Esri Landsat Explorer',
    notes: 'Built on ArcGIS JS SDK & Living Atlas Landsat/MS; standard UI does not expose ascending nighttime thermal calibration.',
  },
  {
    repo: 'radiantearth/stac-browser',
    name: 'STAC Browser (USGS LandsatLook)',
    notes: 'Generic Vue STAC catalog metadata explorer; lacks Planck K1/K2 inversion, split-window ΔT, and Day/Night swipe.',
  },
  {
    repo: 'Kongstad/sat-data-viewer',
    name: 'sat-data-viewer',
    notes: 'React/Vite Planetary Computer viewer for landsat-c2-l2; contains 0 nighttime L8/L9 scenes (L2 pipelines require daytime NDVI).',
  },
  {
    repo: 'developmentseed/titiler',
    name: 'TiTiler / USGS Dynamic Tiler',
    notes: 'USGS’s hosted /dynamic-tiler/scenes/{id}/tiles crashes with HTTP 500 KeyError: "eo:cloud_cover" on nighttime scenes.',
  },
  {
    repo: 'geomatico/maplibre-cog-protocol',
    name: 'maplibre-cog-protocol',
    notes: 'Client-side COG rendering pattern using geotiff.js; inspired NightSight’s zero-backend-tiler architecture.',
  },
];

export const InfoModal: React.FC<InfoModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-[#0f1628] border border-slate-700/90 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-5 py-3.5 bg-[#0b101d] border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Moon className="w-4 h-4 text-orange-400" />
            <h2 className="text-sm font-bold text-white">
              About NightSight — Architecture &amp; GitHub Competitive Landscape
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs text-slate-300 leading-relaxed">
          {/* Why Nighttime Landsat is Hard */}
          <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Cpu className="w-4 h-4" />
              Why Existing Browsers Fail on Nighttime Landsat (And How NightSight Solves It)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded bg-rose-950/25 border border-rose-500/30 space-y-1">
                <div className="font-semibold text-rose-300 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Why Level-2 &amp; USGS Tiler Break at Night
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-300">
                  <li>
                    <strong>0 scenes in Level-2 catalogs:</strong> Planetary Computer &amp; Earth Search
                    only host <code className="text-rose-200">landsat-c2-l2</code>, which requires daytime
                    optical bands for ASTER NDVI emissivity.
                  </li>
                  <li>
                    <strong>USGS Dynamic Tiler HTTP 500:</strong> Calling{' '}
                    <code className="text-rose-200">/dynamic-tiler/scenes/&#123;id&#125;/tiles</code> on any
                    nighttime scene crashes with <code className="text-rose-200">KeyError: 'eo:cloud_cover'</code>.
                  </li>
                  <li>
                    <strong>HTTPS 302 Login Redirect:</strong> Direct <code className="text-rose-200">landsatlook.usgs.gov/data/...</code>{' '}
                    URLs redirect to EROS login.
                  </li>
                </ul>
              </div>

              <div className="p-3 rounded bg-emerald-950/25 border border-emerald-500/30 space-y-1">
                <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  NightSight’s Zero-Auth COG Pipeline
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-300">
                  <li>
                    Queries <code className="text-emerald-200">landsat-c2l1</code> on USGS STAC with{' '}
                    <code className="text-emerald-200">view:sun_elevation &lt; 0</code> (204,500+ scenes).
                  </li>
                  <li>
                    Presigns <code className="text-emerald-200">s3://usgs-landsat/...</code> URLs via{' '}
                    <code className="text-emerald-200">/dynamic-tiler/sign</code> with zero AWS credentials.
                  </li>
                  <li>
                    Streams only the first ~1.6 MB COG header+overview bytes via HTTP Range, decodes 16-bit
                    rasters in browser with <code className="text-emerald-200">geotiff.js</code>, and runs
                    Planck K1/K2 inversion from <code className="text-emerald-200">MTL.json</code> at 60 FPS.
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* GitHub Competitors Table */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Github className="w-4 h-4 text-white" />
              GitHub Ecosystem &amp; Competitive Comparison
            </h3>
            <div className="rounded-lg border border-slate-800 overflow-hidden">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-900 text-slate-400 border-b border-slate-800">
                    <th className="py-2 px-3 font-semibold">Project</th>
                    <th className="py-2 px-3 font-semibold">Repository</th>
                    <th className="py-2 px-3 font-semibold">Comparison vs. NightSight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {COMPETITORS.map((c) => (
                    <tr key={c.repo} className="hover:bg-slate-900/50">
                      <td className="py-2 px-3 font-semibold text-white whitespace-nowrap">{c.name}</td>
                      <td className="py-2 px-3 font-mono text-cyan-400 whitespace-nowrap">
                        <a
                          href={`https://github.com/${c.repo}`}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:underline"
                        >
                          {c.repo}
                        </a>
                      </td>
                      <td className="py-2 px-3 text-slate-300">{c.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
