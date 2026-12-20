"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowUpRight";
import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import { GlobeIcon } from "@phosphor-icons/react/dist/ssr/Globe";
import { PlanetIcon } from "@phosphor-icons/react/dist/ssr/Planet";
import { NavigationArrowIcon } from "@phosphor-icons/react/dist/ssr/NavigationArrow";
import { ShareNetworkIcon } from "@phosphor-icons/react/dist/ssr/ShareNetwork";
import { MinusIcon } from "@phosphor-icons/react/dist/ssr/Minus";
import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import { getThemeDefinition } from "../../lib/config/theme-registry";
import { THEME_IDS, type ThemeId } from "../../types/semantic";
import type { LayerDefinition, MetricSeriesPoint, SemanticLayerId } from "../../types/presentation";
import { summarizeRiceHarvest } from "../RiceReadingPanel";
import type { createScene } from "./scene";
import styles from "./RiceGlobe.module.css";

interface Props {
  series: MetricSeriesPoint[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onFlat: () => void;
  onThemeChange: (theme: ThemeId) => void;
  layers: LayerDefinition[];
  onLayerChange: (id: SemanticLayerId) => void;
  sourceUrl?: string;
  sharePath: string;
}

function Share({ path }: { path: string }) {
  const details = useRef<HTMLDetailsElement>(null);
  const [status, setStatus] = useState("");
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (details.current && !details.current.contains(e.target as Node)) details.current.open = false;
    };
    document.addEventListener("pointerdown",outside);
    return () => document.removeEventListener("pointerdown",outside);
  },[]);
  async function copy() {
    const url = new URL(path,location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setStatus("リンクをコピーしました");
    } catch {
      setStatus(url);
    }
  }
  return <details className={styles.share} ref={details} onToggle={() => setStatus("")}>
    <summary aria-label="共有とメニュー"><ShareNetworkIcon /></summary>
    <div>
      <button onClick={copy}>共有リンクをコピー</button>
      {status && <p role="status">{status}</p>}
      <a href="/sources-license">出典・ライセンス</a>
      <a href="/contact">問い合わせ</a>
      <p>地形　<a href="https://registry.opendata.aws/terrain-tiles/">Mapzen</a> / USGS / NOAA<br/>県境　Natural Earth<br/>テスト運用中</p>
    </div>
  </details>;
}

export function RiceGlobe({ series, selectedId, onSelect, onFlat, onThemeChange, layers, onLayerChange, sourceUrl, sharePath }: Props) {
  const {valid, top, total, complete, share} = summarizeRiceHarvest(series);
  const region = valid.find(point => point.id === selectedId);
  const markers = region && !top.includes(region) ? [...top,region] : top;
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let mounted = true;
    const fail = () => { if (mounted) setState("error"); };
    import("./scene").then(({createScene}) => {
      if (mounted && canvas.current) {
        scene.current = createScene(canvas.current, onSelect, () => setState("ready"), fail);
      }
    }).catch(fail);
    return () => {
      mounted = false;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [onSelect]);
  useEffect(() => {
    scene.current?.update(markers,region?.id ?? null);
  }, [state, markers, region]);

  return <main className={styles.globe} data-state={state} onKeyDown={e => {
    if (e.key !== "Escape" || e.target instanceof HTMLSelectElement) return;
    const open = e.currentTarget.querySelector("details[open]");
    if (open) open.removeAttribute("open");
    else onSelect(null);
  }}>
    <header>
      <div className={styles.brand}>
        <span aria-hidden="true"><GlobeIcon weight="light"/><PlanetIcon weight="thin"/></span>
        日本レジリエンス地図
      </div>
      <div className={styles.filters}>
        <label>コメ<CaretDownIcon/>
          <select value="rice" aria-label="テーマ" onChange={e=>onThemeChange(e.target.value as ThemeId)}>
            {THEME_IDS.map(id=><option key={id} value={id}>{getThemeDefinition(id).label}</option>)}
          </select>
        </label>
        <label>収穫量
          <select value="rice-harvest" aria-label="レイヤー" onChange={e=>onLayerChange(e.target.value as SemanticLayerId)}>
            {layers.map(layer=><option key={layer.id} value={layer.id} disabled={!layer.available}>{layer.label}</option>)}
          </select>
        </label>
      </div>
      <div className={styles.actions}>
        <div className={styles.switcher}>
          <button onClick={onFlat}>2D</button>
          <span aria-current="true">3D</span>
        </div>
        <Share path={sharePath}/>
      </div>
    </header>
    <section className={styles.stage} aria-label="主食用米の収穫量の3D地図">
      <canvas tabIndex={0} ref={canvas} aria-label="日本の3D地図。矢印キーで移動、プラスとマイナスで拡大縮小、Homeで初期位置"/>
      {state === "loading" && <p role="status" className={styles.message}>地形を読み込み中…</p>}
      {state === "error" && <div role="alert" className={styles.message}>
        3D地図を表示できません。<button onClick={onFlat}>2D地図を開く</button>
      </div>}
      {(region ? [region] : top.slice(0,2)).map(p =>
        <button key={p.id} data-id={p.id} hidden className={`globe-callout ${styles.callout}`} onClick={()=>onSelect(p.id)}>
          {p.label} <strong>{p.value.toLocaleString("ja-JP")} t</strong>
        </button>)}
      <div className={styles.tools}>
        <button aria-label="日本中心に戻す" title="日本中心に戻す" onClick={()=>scene.current?.reset()}>
          N<NavigationArrowIcon weight="duotone"/>
        </button>
        <div>
          <button aria-label="地図を拡大" onClick={()=>scene.current?.magnify(1.3)}><PlusIcon/></button>
          <button aria-label="地図を縮小" onClick={()=>scene.current?.magnify(1/1.3)}><MinusIcon/></button>
        </div>
      </div>
    </section>
    <section className={styles.story} aria-live="polite" aria-label="収穫量の概要">
      <p className={styles.kicker}>2023年産　主食用米</p>
      <h1>{region ? <>{region.label}<br/>全国{valid.indexOf(region)+1}位</> : <>日本のコメを<br/>支える産地</>}</h1>
      <p>{region ? `${region.label}の収穫量` : complete ? "全国収穫量" : "収録地域の合計"}</p>
      <p className={styles.value}><strong>{(region?.value ?? total).toLocaleString("ja-JP")}</strong>トン</p>
      <p className={styles.shareOf}>
        {region && complete ? `全国の${(region.value/total*100).toFixed(1)}%を占めます。` :
          share ? `上位5道県で全国の${share}%。` : "収録地域の収穫量を表示しています。"}
      </p>
      {region ? <div className={styles.selection}>
        <button onClick={()=>{scene.current?.reset(); onSelect(null);}}><XIcon/>全国に戻る</button>
        <button onClick={onFlat}>2Dで詳細を見る<CaretRightIcon/></button>
      </div> : <p className={styles.key}>柱の高さは収穫量</p>}
      <a className={styles.source} href={sourceUrl ?? "/sources-license"} target="_blank" rel="noreferrer">
        出典　農林水産省 / e-Stat <ArrowUpRightIcon/>
      </a>
    </section>
    <nav className={styles.ranking} aria-label="収穫量上位5道県">
      {top.map((p,i) => <button key={p.id} onClick={()=>onSelect(p.id)}
        aria-pressed={p.id === region?.id} data-current={p.id === (region ?? top[0]).id}>
        <span>{i+1}</span>{p.label}<CaretRightIcon weight="bold"/>
      </button>)}
    </nav>
  </main>;
}
