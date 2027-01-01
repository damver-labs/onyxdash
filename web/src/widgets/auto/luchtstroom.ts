// Lucht uit de brede spleet in het dashboard, zoals in de Tesla-app: een zachte gloed die de auto in waaiert. Amber bij verwarmen, cyaan bij koelen, en langs de voorruit bij ontdooien.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Lucht = '' | 'warm' | 'koel' | 'ontdooi';
// TeslaMate zegt alleen of het klimaat aanstaat, niet wat het doet. Dat volgt uit de temperaturen; zonder ingestelde temperatuur rekent dit met 21 graden.
export function luchtstand(k: { aan: boolean; binnen: number | null; buiten: number | null; doel?: number | null; ontdooi?: boolean }): Lucht {
  if (k.ontdooi) return 'ontdooi'; if (!k.aan) return '';
  const doel = k.doel ?? 21; if (k.binnen != null && Math.abs(k.binnen - doel) > 0.5) return k.binnen < doel ? 'warm' : 'koel';
  return (k.buiten ?? 15) < doel ? 'warm' : 'koel';
}

// Een straal is een stapel zachte vellen. u loopt met de lucht mee, v gaat over de breedte, laag is de hoogte in de stapel (-1 tot 1).
type Straal = { soort: 0 | 1 | 2; lagen: number; punt: (u: number, v: number, laag: number) => [number, number, number] };
// Vooraan is -z, de bestuurder zit op -x. De spleet zit op 1,03 m hoog, vlak voor de rand van het dashboard.
const uitSpleet = (x: number, breed: number, lang: number, zij: number): Straal => ({ soort: 0, lagen: 9, punt: (u, v, l) => [x + (v - 0.5) * breed * (1 + 0.3 * u) + zij * u * u, 1.03 + 0.13 * u - 0.05 * u * u + l * (0.006 + 0.1 * u), -0.655 + lang * u] });
const STRALEN: Straal[] = [
  uitSpleet(0.36, 0.5, 0.78, 0.03), uitSpleet(-0.38, 0.5, 0.78, -0.03),
  ...[-1, 1].map((k): Straal => ({ soort: 0, lagen: 7, punt: (u, v, l) => [k * (0.055 + 0.16 * u) + (v - 0.5) * (0.09 + 0.24 * u), 0.76 + 0.2 * u + l * (0.006 + 0.07 * u), 0.24 + 0.5 * u] })), // middenconsole, naar de achterbank
  { soort: 1, lagen: 3, punt: (u, v, l) => { const x = (v - 0.5) * 1.2; return [x * (1 - 0.1 * u), 1.085 + 0.33 * u - 0.012 * (l + 1), -1.02 + 0.6 * u + (0.13 + 0.09 * u) * x * x + 0.012 * (l + 1)]; } }, // langs de voorruit
  { soort: 2, lagen: 1, punt: (u, v) => [(v - 0.5) * 1.34, 1.024 + 0.014 * u, -0.652 + 0.006 * u] }, // de lichtlijn van de spleet zelf
];

export class Luchtstroom {
  mesh: Mesh<BufferGeometry, ShaderMaterial>; stand: Lucht = ''; private cabine = 0; private ruit = 0;
  // kracht: hoe fel, passend bij de belichting van de scene.
  constructor(kracht = 0.5) {
    const pos: number[] = [], uv: number[] = [], s: number[] = [], ix: number[] = [], U = 22, V = 10;
    STRALEN.forEach((q, n) => { for (let k = 0; k < q.lagen; k++) {
      const l = q.lagen > 1 ? (k / (q.lagen - 1)) * 2 - 1 : 0, b = pos.length / 3; for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) { pos.push(...q.punt(i / U, j / V, l)); uv.push(i / U, j / V); s.push(q.soort, l, n * 7.3); }
      for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = b + i * (V + 1) + j; ix.push(a, a + 1, a + V + 1, a + 1, a + V + 2, a + V + 1); }
    } });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('straal', new BufferAttribute(new Float32Array(s), 3)); g.setIndex(ix);
    const m = new ShaderMaterial({
      uniforms: { t: { value: 0 }, a: { value: 0 }, b: { value: 0 }, kracht: { value: kracht }, kern: { value: new Color() }, waas: { value: new Color() } }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: 'attribute vec3 straal;varying vec2 u;varying vec3 s;void main(){u=uv;s=straal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u;varying vec3 s;uniform float t,a,b,kracht;uniform vec3 kern,waas;
        float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
        float r(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){
          float rand=smoothstep(0.,.3,u.y)*smoothstep(1.,.7,u.y);
          if(s.x>1.5){float lijn=smoothstep(0.,.06,u.y)*smoothstep(1.,.94,u.y)*(1.-.75*exp(-pow((u.y-.5)/.05,2.)));gl_FragColor=vec4(kern*lijn*a*1.5*mix(kracht,1.,.15),1.);return;}
          vec2 p=vec2(u.x*2.6-t*.85,u.y*5.+s.z+s.y*1.7);float golf=.62*r(p+vec2(0.,.6*r(p*.7)))+.38*r(p*vec2(2.1,2.7)+3.);golf=.35+1.3*smoothstep(.2,.85,golf);
          float ver=s.x<.5?exp(-3.1*u.x)*(1.-u.x):smoothstep(0.,.1,u.x)*pow(1.-u.x,1.3)*.75;
          float w=ver*rand*golf*exp(-1.6*s.y*s.y)*(s.x<.5?a*.36*kracht:b*.32*kracht);
          gl_FragColor=vec4(mix(waas,kern,exp(-5.*u.x))*w,1.);
        }`,
    });
    this.mesh = new Mesh(g, m); this.mesh.name = 'Luchtstroom'; this.mesh.renderOrder = 6; /* na het glas, anders zie je hem niet door de ruiten */ this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.userData.door = true; this.mesh.raycast = () => {};
  }
  zet(l: Lucht) {
    if (l === this.stand) return false; this.stand = l; if (!l) return true; const u = this.mesh.material.uniforms, koel = l === 'koel';
    u.kern.value.set(koel ? 0x62dcff : 0xffbe4d); u.waas.value.set(koel ? 0x0a86c8 : 0xd96f08); return true;
  }
  // Loopt rustig in en uit; geeft terug of er nog iets beweegt.
  stap(t: number, dt: number) {
    const k = Math.min(1, dt * 2.5), doel = this.stand ? 1 : 0, ruit = this.stand === 'ontdooi' ? 1.2 : 0, naar = (v: number, d: number) => (Math.abs(d - v) < 0.01 ? d : v + (d - v) * k);
    this.cabine = naar(this.cabine, doel); this.ruit = naar(this.ruit, ruit); const u = this.mesh.material.uniforms; u.t.value = t; u.a.value = this.cabine; u.b.value = this.ruit; return (this.mesh.visible = this.cabine > 0 || this.ruit > 0);
  }
  weg() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
