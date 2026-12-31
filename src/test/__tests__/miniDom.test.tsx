import { active, button, click, field, mount, press, type } from '../miniDom';
import { useEffect, useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

function Sample({ onSubmit, onEscape }: { onSubmit: (v: string) => void; onEscape: () => void }) {
  const [name, setName] = useState('');
  const [pick, setPick] = useState('');
  const [on, setOn] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onEscape(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onEscape]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(`${name}/${pick}/${on}`); }}>
      <button ref={first} type="button">แรก</button>
      <label htmlFor="name">ชื่อ</label>
      <input id="name" value={name} onChange={(e) => setName(e.target.value)} />
      {['ก', 'ข'].map((v) => (
        <label key={v}><input type="radio" name="pick" checked={pick === v} onChange={() => setPick(v)} />ตัวเลือก {v}</label>
      ))}
      <label><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />เปิดใช้</label>
      <button type="submit" disabled={!name}>ส่ง</button>
      <output>{name.toUpperCase()}</output>
    </form>
  );
}

describe('DOM จำลองของเทสต์', () => {
  it('พิมพ์ เลือก ติ๊ก แล้วส่งฟอร์มได้เหมือนเบราว์เซอร์', async () => {
    const onSubmit = vi.fn();
    const view = await mount(<Sample onSubmit={onSubmit} onEscape={vi.fn()} />);

    await click(button(view.root, 'ส่ง'));   // ยังปิดอยู่
    expect(onSubmit).not.toHaveBeenCalled();
    await type(field(view.root, 'ชื่อ'), 'abc');
    await click(field(view.root, 'ตัวเลือก ก'));
    await click(field(view.root, 'ตัวเลือก ข'));
    await click(field(view.root, 'เปิดใช้'));
    await click(button(view.root, 'ส่ง'));

    expect(view.text()).toContain('ABC');
    expect(onSubmit).toHaveBeenCalledWith('abc/ข/true');
    await view.unmount();
  });

  it('โฟกัสและคีย์บอร์ดไปถึง window', async () => {
    const onEscape = vi.fn();
    const view = await mount(<Sample onSubmit={vi.fn()} onEscape={onEscape} />);

    expect(active()?.textContent).toBe('แรก');
    await press(active(), 'Escape');
    expect(onEscape).toHaveBeenCalledTimes(1);

    await view.unmount();
    await press(null, 'Escape');
    expect(onEscape).toHaveBeenCalledTimes(1);
  });
});
