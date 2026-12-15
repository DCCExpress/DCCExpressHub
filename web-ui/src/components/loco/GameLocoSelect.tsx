import { Group, Select, Text } from "@mantine/core";
import { cityText } from "@domain/cityEconomy";
import type { Loco } from "@domain/types";
import LocoImage from "./LocoImage";

type Fleet = { locos: Loco[] };
type Choice = Fleet & { address: number };

function Picture({ locos, address }: Choice) {
  const loco = locos.find(l => l.address === address);
  return <LocoImage locoId={loco?.id ?? ""} locoAddress={address}
    image={loco?.image} name={loco?.name} width={78} height={36}/>;
}

function label(locos: Loco[], address: number) {
  return (locos.find(l => l.address === address)?.name?.trim() || cityText("loco")) + " · #" + address;
}

export function GameLoco({ locos, address }: Choice) {
  return <Group gap={6}>
    <Picture locos={locos} address={address}/>
    <Text size="sm" fw={600}>{label(locos,address)}</Text>
  </Group>;
}

type Props = Fleet & {
  addresses: number[];
  value: string | null;
  onChange: (value: string | null) => void;
  block?: (address: number) => string;
  disabled?: boolean;
  clearable?: boolean;
};

export default function GameLocoSelect({locos, addresses, value, onChange, block, disabled=false, clearable=false}: Props) {
  const data = [...new Set(addresses)].filter(a => a > 0).map(a => {
    const track = block?.(a);
    return {value:String(a), label:label(locos,a) + (track ? " · " + track : "")};
  });
  return <Select label={cityText("loco")} placeholder="—" searchable
    data={data} value={value} onChange={onChange} disabled={disabled}
    clearable={clearable} allowDeselect={clearable} styles={{input:{minHeight:48}}}
    leftSectionWidth={value ? 94 : 0} leftSectionPointerEvents="none"
    leftSection={value ? <Picture locos={locos} address={Number(value)}/> : null}
    renderOption={({option}) => <Group wrap="nowrap" gap="sm">
      <Picture locos={locos} address={Number(option.value)}/>
      <Text size="sm" fw={600}>{option.label}</Text>
    </Group>}/>;
}
