// Why the relay closed a connection. The pages turn these into messages.
export const CLOSE = {
  badFrame: 4000,
  replaced: 4001,
  notHost: 4003,
  noRoom: 4004,
  full: 4005,
  silent: 4008,
  idle: 4009,
  expired: 4010,
  kicked: 4011,
  tooFast: 4012,
  tooManyRooms: 4013,
  limit: 4015,
};
