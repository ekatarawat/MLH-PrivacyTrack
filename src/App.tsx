/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { Shield, FolderOpen, CheckCircle2, AlertTriangle, Info } from 'lucide-react';

type DemoScenario = 'news' | 'bbc' | 'wikipedia' | 'restricted';

interface Finding {
  host: string;
  name: string;
  category: string;
  source: 'database' | 'ai' | 'none';
}

const SCENARIOS: Record<
  DemoScenario,
  {
    label: string;
    site: string;
    restricted?: boolean;
    findings: Finding[];
  }
> = {
  news: {
    label: 'News Site',
    site: 'www.dailynews-example.com',
    findings: [
      { host: 'www.google-analytics.com', name: 'Google Analytics', category: 'Analytics', source: 'database' },
      { host: 'www.googletagmanager.com', name: 'Google Tag Manager', category: 'Tag management', source: 'database' },
      { host: 'securepubads.g.doubleclick.net', name: 'Google DoubleClick', category: 'Advertising', source: 'database' },
      { host: 'pagead2.googlesyndication.com', name: 'Google AdSense / Ad Manager', category: 'Advertising', source: 'database' },
      { host: 'static.criteo.net', name: 'Criteo', category: 'Advertising', source: 'database' },
      { host: 'cdn.taboola.com', name: 'Taboola', category: 'Advertising', source: 'database' },
      { host: 'static.hotjar.com', name: 'Hotjar', category: 'Behavior analytics', source: 'database' },
      { host: 'connect.facebook.net', name: 'Meta Pixel / Facebook SDK', category: 'Social', source: 'database' },
      { host: 'sb.scorecardresearch.com', name: 'ScorecardResearch', category: 'Analytics', source: 'database' },
      { host: 'cdn.jsdelivr.net', name: 'jsDelivr', category: 'CDN / infrastructure', source: 'database' },
      { host: 'metrics.partner-feed.org', name: 'metrics.partner-feed.org', category: 'Unclassified', source: 'none' },
    ],
  },
  bbc: {
    label: 'Two-part TLD (bbc.co.uk)',
    site: 'www.bbc.co.uk',
    findings: [
      { host: 'sb.scorecardresearch.com', name: 'ScorecardResearch', category: 'Analytics', source: 'database' },
      { host: 'static.chartbeat.com', name: 'Chartbeat', category: 'Analytics', source: 'database' },
      { host: 'gn-cdn.fastly.net', name: 'Fastly', category: 'CDN / infrastructure', source: 'database' },
    ],
  },
  wikipedia: {
    label: 'Wikipedia',
    site: 'en.wikipedia.org',
    findings: [],
  },
  restricted: {
    label: 'Restricted Page',
    site: 'chrome://extensions',
    restricted: true,
    findings: [],
  },
};

export default function App() {
  const [scenario, setScenario] = useState<DemoScenario>('news');
  const active = SCENARIOS[scenario];
  const count = active.findings.length;
  const risk = count > 15 ? 'High' : count > 5 ? 'Medium' : 'Low';

  const grouped = active.findings.reduce<Record<string, Finding[]>>((acc, item) => {
    acc[item.category] = acc[item.category] || [];
    acc[item.category].push(item);
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 p-6 md:p-10 font-sans">
      <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">PrivacyTrack (MV3 Chrome Extension)</h1>
              <p className="text-sm text-slate-600">
                Built as a standalone, zero-dependency Manifest V3 extension in <code className="px-1.5 py-0.5 bg-slate-200 rounded text-xs">privacylens/</code>
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <FolderOpen className="w-4 h-4 text-indigo-600" />
              <span>Load Unpacked in Chrome</span>
            </div>
            <ol className="list-decimal list-inside text-sm text-slate-700 space-y-1.5">
              <li>Open <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs">chrome://extensions</code> and enable <strong>Developer mode</strong>.</li>
              <li>Click <strong>Load unpacked</strong> and select the <code className="px-1.5 py-0.5 bg-slate-100 rounded text-xs">privacylens/</code> folder.</li>
              <li>Browse any website, then click the PrivacyTrack toolbar icon.</li>
              <li>Optionally click the gear icon to enter a free Gemini API key for AI summaries, gap classification, and chat.</li>
            </ol>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-slate-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Included Extension Files</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono">
              {[
                'manifest.json',
                'background.js',
                'trackers.json',
                'popup.html',
                'popup.css',
                'popup.js',
                'README.md',
              ].map((file) => (
                <div key={file} className="px-2.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-700">
                  privacylens/{file}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex gap-3 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <strong>Demo Security Note:</strong> Never commit or share an extension folder after entering an API key, set a low spending limit, and check the model constants in <code className="px-1 py-0.5 bg-amber-100 rounded">popup.js</code>.
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(SCENARIOS) as DemoScenario[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setScenario(key)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
                  scenario === key
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {SCENARIOS[key].label}
              </button>
            ))}
          </div>

          <div className="w-[400px] max-w-full bg-white border border-slate-200 rounded-xl shadow-sm p-3 space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div>
                <div className="text-sm font-bold">PrivacyTrack</div>
                <div className="text-[11px] text-slate-500">Popup UI preview (sample data)</div>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600">
                400px
              </span>
            </div>

            {active.restricted ? (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 text-center text-xs text-slate-600">
                PrivacyTrack cannot observe browser-internal pages or the Chrome Web Store.
              </div>
            ) : (
              <>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex items-center justify-between">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{active.site}</div>
                    <div className="text-xs text-slate-500">Third-party domains observed</div>
                  </div>
                  <div className="text-3xl font-extrabold text-indigo-600">{count}</div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Summary</span>
                    <span
                      className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full border ${
                        risk === 'High'
                          ? 'bg-red-100 text-red-800 border-red-200'
                          : risk === 'Medium'
                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                            : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {risk} risk
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {count === 0
                      ? 'No third-party domains were observed while this page loaded. Observing network requests alone does not prove what data any server receives or how it is used.'
                      : `PrivacyTrack observed ${count} third-party domains contacted during this page load. Observing a request does not prove what data a provider receives or how it is used.`}
                  </p>
                </div>

                {count === 0 ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 text-center text-xs font-medium text-emerald-800">
                    No third-party domains observed on this page.
                  </div>
                ) : (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2 max-h-56 overflow-y-auto">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Observed connections & domains
                    </div>
                    {Object.entries(grouped).map(([cat, items]) => (
                      <div key={cat} className="bg-white border border-slate-200 rounded-lg p-2">
                        <div className="flex items-center justify-between text-xs font-semibold mb-1">
                          <span>{cat}</span>
                          <span className="text-slate-500">{items.length}</span>
                        </div>
                        <ul className="space-y-1">
                          {items.map((item) => (
                            <li key={item.host} className="text-[11px] flex justify-between gap-2 text-slate-700">
                              <span className="truncate">{item.name}</span>
                              <span className="font-mono text-slate-400 truncate">{item.host}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-start gap-2 text-[11px] text-slate-500 pt-1">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>Live network capture runs inside Chrome via the unpacked extension in privacylens/.</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
