import type { CreateScene } from './api';

/** Plain HTML stand-in for the 3D scene: enough to play the puzzle and test it. */
export const createDebugScene: CreateScene = (container, { role, onIntent }) => {
  const root = document.createElement('div');
  root.className = 'debug-scene';
  root.dataset.role = role;
  container.append(root);

  let trips = 0;
  let bang = false;
  return {
    applyState({ breakers }, { initial }) {
      if (initial) bang = false;
      else if (breakers.trips !== trips) bang = true;
      else bang = false;
      trips = breakers.trips;

      root.replaceChildren();
      const title = document.createElement('h2');
      title.textContent = role === 'living' ? 'Living room: breaker panel' : 'Kitchen';
      root.append(title);

      const list = document.createElement('div');
      list.className = 'debug-list';
      if (role === 'living') {
        breakers.switches.forEach((on, index) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.switch = String(index);
          button.setAttribute('aria-pressed', String(on));
          button.textContent = `Switch ${index + 1}: ${on ? 'ON' : 'off'}`;
          button.onclick = () => onIntent({ type: 'breaker/toggle', index });
          list.append(button);
        });
      } else {
        for (const [id, on] of Object.entries(breakers.powered)) {
          const item = document.createElement('div');
          item.dataset.appliance = id;
          item.dataset.on = String(on);
          item.textContent = `${id}: ${on ? 'ON' : 'off'}`;
          list.append(item);
        }
      }
      root.append(list);

      const note = document.createElement('p');
      note.dataset.status = breakers.solved ? 'solved' : breakers.fuseOut ? 'fuse' : 'open';
      note.textContent = breakers.solved
        ? 'The stove is on. Solved!'
        : breakers.fuseOut
          ? `The fuse is out${bang ? ' (bang!)' : ''}.`
          : '';
      root.append(note);
    },
    setRemotePlayer() {},
    getPose: () => ({ position: [0, 1.6, 0], yaw: 0, pitch: 0 }),
    dispose: () => root.remove(),
  };
};
