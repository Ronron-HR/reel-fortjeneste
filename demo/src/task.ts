/** Giver browseren en tur mellem to tunge opgaver. Bruger ikke ur, så en stoppet tid ikke holder siden tilbage. */
export const nextTask = (): Promise<void> => new Promise((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = () => resolve();
  channel.port2.postMessage(null);
});
