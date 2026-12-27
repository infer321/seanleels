// Top-down diagram of the slit lamp: eye, microscope, light arm and beam. Moves with the controls.
import { magOf, focusLean } from './optics.js';

const EYE = { x: 160, y: 196 };

export function createLamp(svg) {
  svg.setAttribute('viewBox', '-24 -4 368 220'); // even room on both sides, so the light's name fits wherever the arm swings
  svg.innerHTML = `
    <title id="lampTitle">Top view of the slit lamp</title>
    <desc id="lampDesc"></desc>
    <line class="axis" x1="${EYE.x}" y1="${EYE.y}" x2="${EYE.x}" y2="18"/>
    <g id="lampBase"><path class="arc" id="lampArc" d=""/>
    <text class="lbl" id="lampAngle" x="0" y="0"></text>
    <polygon class="beam" id="lampBeam" points=""/>
    <g id="lampArm"><line class="arm" x1="${EYE.x}" y1="${EYE.y}" x2="${EYE.x}" y2="${EYE.y - 120}"/>
      <rect class="head" x="${EYE.x - 13}" y="${EYE.y - 150}" width="26" height="34" rx="2"/></g>
    <g id="lampScope"><rect class="scope" x="${EYE.x - 11}" y="22" width="22" height="92" rx="2"/>
      <rect class="scope" x="${EYE.x - 20}" y="10" width="40" height="16" rx="2"/></g>
      <text class="lbl" id="lampScopeName" x="${EYE.x + 28}" y="70">Microscope</text>
      <text class="lbl" id="lampLight" x="0" y="0">Light</text>
      <text class="lbl" id="lampMag" x="${EYE.x + 28}" y="90"></text></g>
    <circle class="eye" cx="${EYE.x}" cy="${EYE.y}" r="16"/>
    <text class="lbl" x="${EYE.x + 24}" y="${EYE.y + 5}">Eye</text>`;
  const $ = (id) => svg.querySelector(`#${id}`);

  // `state` is what to draw this frame; `goal` is what the controls say, for the words
  return function update(state, goal) {
    const a = state.illumAngle;
    const rad = (a * Math.PI) / 180;
    $('lampArm').setAttribute('transform', `rotate(${-a} ${EYE.x} ${EYE.y})`);
    // The joystick moves the light and the microscope together. The eye is at the bottom, so toward the patient (negative) is down
    $('lampBase').setAttribute('transform', `translate(0 ${-focusLean(state.focus) * 10})`);
    const half = Math.max(0.6, Math.min(8, state.slitWidth * 0.8));
    const far = 118;
    const fx = EYE.x - Math.sin(rad) * far;
    const fy = EYE.y - Math.cos(rad) * far;
    const px = Math.cos(rad) * half;
    const py = -Math.sin(rad) * half;
    $('lampBeam').setAttribute('points', `${fx + px},${fy + py} ${fx - px},${fy - py} ${EYE.x - px * 0.4},${EYE.y - 16 - py * 0.4} ${EYE.x + px * 0.4},${EYE.y - 16 + py * 0.4}`);
    const r = 58;
    $('lampArc').setAttribute('d', Math.abs(a) > 0.5 ? `M ${EYE.x} ${EYE.y - r} A ${r} ${r} 0 0 ${a > 0 ? 0 : 1} ${EYE.x - Math.sin(rad) * r} ${EYE.y - Math.cos(rad) * r}` : '');
    const la = $('lampAngle');
    la.textContent = `${Math.abs(Math.round(a))}°`;
    // The angle and the microscope's name sit across the axis from the light, clear of the arm at any angle
    const side = a < 0 ? -1 : 1;
    const across = (el, d) => {
      el.setAttribute('x', EYE.x + side * d);
      el.setAttribute('text-anchor', side > 0 ? 'start' : 'end');
    };
    across(la, 6);
    across($('lampScopeName'), 28);
    across($('lampMag'), 28);
    la.setAttribute('y', EYE.y - r + 4);
    const lt = $('lampLight');
    lt.setAttribute('x', EYE.x - Math.sin(rad) * 156 - side * 16);
    lt.setAttribute('text-anchor', side > 0 ? 'end' : 'start');
    lt.setAttribute('y', EYE.y - Math.cos(rad) * 150 + 4);
    $('lampMag').textContent = `${magOf(goal)}×`;
    $('lampDesc').textContent = `The light arm is ${Math.abs(goal.illumAngle) < 0.5 ? 'in line with' : `${Math.abs(Math.round(goal.illumAngle))}° to the ${goal.illumAngle < 0 ? 'right' : 'left'} of`} the microscope; the light and microscope are ${goal.focus > 0.05 ? 'pulled back from' : goal.focus < -0.05 ? 'pushed toward' : 'at'} the point where the cornea is sharp.`;
  };
}
