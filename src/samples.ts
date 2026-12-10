// Sample frames. Note: no hardcoded colors/fonts - only foundation variables.
export const sampleHero = `
<section style="padding:calc(var(--space)*5);display:flex;flex-direction:column;gap:calc(var(--space)*2)">
  <span style="color:var(--color-primary);font-weight:600;font-size:.85em;letter-spacing:.08em;text-transform:uppercase">New</span>
  <h1 style="font-family:var(--font-heading);font-size:2.4em;line-height:1.1;margin:0">Calm tools for busy teams</h1>
  <p style="color:var(--color-muted);margin:0;max-width:34ch">Plan, track and ship without the noise. Built for people who value focus.</p>
  <div style="display:flex;gap:var(--space)">
    <button style="background:var(--color-primary);color:var(--color-primary-text);border:0;padding:calc(var(--space)*1.5) calc(var(--space)*3);border-radius:var(--radius);font:inherit;font-weight:600">Get started</button>
    <button style="background:transparent;color:var(--color-text);border:1px solid var(--color-border);padding:calc(var(--space)*1.5) calc(var(--space)*3);border-radius:var(--radius);font:inherit">Learn more</button>
  </div>
</section>`

export const samplePricing = `
<section style="padding:calc(var(--space)*4);display:grid;gap:calc(var(--space)*2)">
  <h2 style="font-family:var(--font-heading);margin:0">Pricing</h2>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--space)*2)">
    ${['Starter|$0', 'Pro|$24'].map((p) => { const [n, v] = p.split('|'); return `
    <div style="background:var(--color-surface);border:1px solid var(--color-border);border-radius:var(--radius);padding:calc(var(--space)*3)">
      <div style="color:var(--color-muted)">${n}</div>
      <div style="font-family:var(--font-heading);font-size:2em">${v}<span style="font-size:.4em;color:var(--color-muted)">/mo</span></div>
      <button style="margin-top:calc(var(--space)*2);width:100%;background:var(--color-primary);color:var(--color-primary-text);border:0;padding:calc(var(--space)*1.25);border-radius:var(--radius);font:inherit">Choose ${n}</button>
    </div>`}).join('')}
  </div>
</section>`
