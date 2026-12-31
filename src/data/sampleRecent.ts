export interface RecentRepair {
  /** Building, and apartment or null for the whole building. */
  at: [string, string | null];
  /** Days since it was finished, and days from sending the worker to finishing. */
  ago: number;
  took: number;
  title: string;
  work: string;
  cost: number;
  hours: number;
  worker: string;
  /** Drawings before and after. */
  picture?: 'leak' | 'outlet' | 'door' | 'appliance' | 'heater';
  /** On the receipt. */
  bought?: string;
  /** A first try that did not fix it. */
  back?: { work: string; cost: number; why: string };
}

/** Made-up repairs from the last months, reported in full. */
export const recentRepairs: RecentRepair[] = [
  { at: ['b2', '103'], ago: 9, took: 1, title: 'Kitchen sink leak', work: 'New trap and washers.', cost: 32, hours: 1, worker: 'Manny', picture: 'leak', bought: 'P-trap kit' },
  { at: ['b2', '203'], ago: 13, took: 5, title: 'Toilet leaking at base', work: 'New wax ring and bolts.', cost: 64, hours: 2.5, worker: 'Luis', picture: 'leak', bought: 'Wax ring' },
  { at: ['b1', '1C'], ago: 18, took: 2, title: 'Shower drain clogged', work: 'Snaked the drain.', cost: 0, hours: 1, worker: 'Manny', picture: 'leak' },
  { at: ['b2', '302'], ago: 22, took: 1, title: 'Water under dishwasher', work: 'New hose clamp and seal.', cost: 28, hours: 1, worker: 'Manny', picture: 'appliance', bought: 'Hose clamp' },
  { at: ['b4', '301'], ago: 26, took: 6, title: 'Bathroom faucet drips', work: 'New cartridge.', cost: 58, hours: 2, worker: 'Luis', picture: 'leak', bought: 'Cartridge', back: { work: 'Tightened the handle.', cost: 0, why: 'Dripping again the next day.' } },
  { at: ['b2', '404'], ago: 33, took: 2, title: 'Kitchen drain backs up', work: 'Cleared the line to the wall.', cost: 18, hours: 1.5, worker: 'Manny', picture: 'leak', bought: 'Drain cleaner' },
  { at: ['b3', '2B'], ago: 38, took: 1, title: 'Leak behind toilet', work: 'New supply line.', cost: 22, hours: 0.5, worker: 'Manny', picture: 'leak', bought: 'Supply line' },
  { at: ['b2', '101'], ago: 44, took: 7, title: 'Bathroom sink leak', work: 'New drain assembly.', cost: 71, hours: 2.5, worker: 'Luis', picture: 'leak', bought: 'Sink drain', back: { work: 'Sealed the drain.', cost: 12, why: 'Water in the cabinet again.' } },
  { at: ['b1', '2A'], ago: 50, took: 2, title: 'Low water pressure in shower', work: 'Cleaned the valve.', cost: 15, hours: 1, worker: 'Manny', picture: 'leak' },
  { at: ['b2', '202'], ago: 58, took: 5, title: 'Pipe leak in bathroom wall', work: 'Replaced a section of pipe.', cost: 95, hours: 4, worker: 'Luis', picture: 'leak', bought: 'Copper pipe' },
  { at: ['b2', '304'], ago: 69, took: 1, title: 'Garbage disposal leaks', work: 'New flange and putty.', cost: 36, hours: 1, worker: 'Manny', picture: 'leak', bought: 'Sink flange' },
  { at: ['b4', '103'], ago: 77, took: 6, title: 'Tub drain slow', work: 'Cleared the drain.', cost: 48, hours: 2, worker: 'Luis', picture: 'leak', bought: 'Drain snake', back: { work: 'Poured in cleaner.', cost: 14, why: 'Still slow after two days.' } },
  { at: ['b2', '402'], ago: 86, took: 2, title: 'Toilet keeps running', work: 'New fill valve.', cost: 24, hours: 0.5, worker: 'Manny', picture: 'leak', bought: 'Fill valve' },
  { at: ['b2', '103'], ago: 101, took: 4, title: 'Kitchen faucet leaks', work: 'New faucet.', cost: 119, hours: 2, worker: 'Luis', picture: 'leak', bought: 'Kitchen faucet' },
  { at: ['b2', '201'], ago: 112, took: 1, title: 'Sink drains slowly', work: 'Cleared the trap.', cost: 0, hours: 0.5, worker: 'Manny', picture: 'leak' },
  { at: ['b2', '103'], ago: 133, took: 6, title: 'Shower leaks into hall', work: 'New pan seal.', cost: 88, hours: 3.5, worker: 'Luis', picture: 'leak', bought: 'Shower seal' },
  { at: ['b4', '402'], ago: 12, took: 3, title: 'Bedroom outlet sparks', work: 'New outlet and wire ends.', cost: 19, hours: 1, worker: 'Volt Electric', picture: 'outlet', bought: 'Outlet' },
  { at: ['b1', '3A'], ago: 29, took: 2, title: 'Hall light flickers', work: 'New switch.', cost: 14, hours: 0.5, worker: 'Volt Electric', picture: 'outlet', bought: 'Switch' },
  { at: ['b3', '1A'], ago: 54, took: 4, title: 'Breaker trips at night', work: 'New breaker.', cost: 46, hours: 1.5, worker: 'Volt Electric', picture: 'outlet', bought: 'Breaker 20A' },
  { at: ['b2', '303'], ago: 91, took: 3, title: 'Kitchen outlets dead', work: 'Reset and replaced the outlet.', cost: 27, hours: 1, worker: 'Volt Electric', picture: 'outlet', bought: 'GFCI outlet' },
  { at: ['b4', '202'], ago: 36, took: 3, title: 'Heater blows cold', work: 'New thermostat.', cost: 84, hours: 1.5, worker: 'Valley Mechanical', picture: 'heater', bought: 'Thermostat' },
  { at: ['b2', '204'], ago: 62, took: 2, title: 'No heat in living room', work: 'Bled the radiator.', cost: 0, hours: 1, worker: 'Valley Mechanical', picture: 'heater' },
  { at: ['b1', '1B'], ago: 21, took: 4, title: 'Front door will not lock', work: 'New strike plate and lock.', cost: 52, hours: 1, worker: 'Luis', picture: 'door', bought: 'Door lock' },
  { at: ['b4', '501'], ago: 47, took: 1, title: 'Bedroom door off hinges', work: 'Longer screws and new hinges.', cost: 16, hours: 0.5, worker: 'Manny', picture: 'door', bought: 'Hinges' },
  { at: ['b3', '2A'], ago: 80, took: 3, title: 'Window lock broken', work: 'New latch.', cost: 21, hours: 0.5, worker: 'Manny', picture: 'door', bought: 'Window latch' },
  { at: ['b2', '401'], ago: 66, took: 3, title: 'Refrigerator leaks', work: 'Cleared the drain line.', cost: 0, hours: 1, worker: 'Manny', picture: 'appliance' },
];
