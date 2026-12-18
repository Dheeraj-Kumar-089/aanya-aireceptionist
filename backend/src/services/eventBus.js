import { EventEmitter } from "node:events";

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

export const eventBus = {
  emitEvent(type, payload = {}) {
    const event = {
      type,
      timestamp: new Date().toISOString(),
      payload,
    };
    emitter.emit("clinic-event", event);
    return event;
  },

  subscribe(listener) {
    emitter.on("clinic-event", listener);
    return () => {
      emitter.off("clinic-event", listener);
    };
  },
};
