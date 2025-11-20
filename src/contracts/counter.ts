export const COUNTER_ADDRESS = "0xd61dd941b0ab3905c6c579b5e3d3554a01bfd697";

export const COUNTER_ABI = [
  "function value() view returns (string)",
  "function set(string _v)",
  "event ValueChanged(string newValue, address indexed changer)"
];