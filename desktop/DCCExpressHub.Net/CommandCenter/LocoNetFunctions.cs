namespace DCCExpressHub.Net.CommandCenter;

// DCC function groups on LocoNet. A group is a replacement, not a single-bit toggle.
// See JMRI SlotManager.sendPacket and LocoNetMessageInterpret (OPC_IMM_PACKET).
internal static class LocoNetFunctions
{
    internal const uint SlotMask = 0x1FF; // DIRF and SND only
    internal static uint GroupMask(int fn) =>
        fn <= 12 ? 0x0Fu << 9 : fn <= 20 ? 0xFFu << 13 : 0xFFu << 21;

    internal static byte[] Encode(int address, int fn, uint functions)
    {
        // The station supplies the DCC checksum. SendPacketAsync adds the LocoNet checksum.
        byte[] frame = [0xED, 0x0B, 0x7F, 0, 0, 0, 0, 0, 0, 0];
        int length = 0;
        void Append(int value)
        {
            frame[4] |= (byte)(((value >> 7) & 1) << length);
            frame[5 + length++] = (byte)(value & 0x7F);
        }

        if (address >= 128) Append(0xC0 | (address >> 8));
        Append(address);
        if (fn <= 12)
            Append(0xA0 | (int)((functions >> 9) & 0x0F));
        else
        {
            Append(fn <= 20 ? 0xDE : 0xDF);
            Append((int)(functions >> (fn <= 20 ? 13 : 21)));
        }
        frame[3] = (byte)((length << 4) | 3); // four transmissions
        return frame;
    }

    internal static bool TryDecode(ReadOnlySpan<byte> frame, out int address, out uint mask, out uint value)
    {
        address = 0;
        mask = value = 0;
        if (frame.Length != 11 || frame[0] != 0xED || frame[1] != 11 || frame[2] != 0x7F)
            return false;
        int length = frame[3] >> 4;
        if (length is < 2 or > 4) return false;
        Span<byte> dcc = stackalloc byte[4];
        for (int i = 0; i < length; i++)
            dcc[i] = (byte)(frame[5 + i] | (((frame[4] >> i) & 1) << 7));

        // Exclude accessory, broadcast, programming and non-function instructions.
        int index = 1;
        if (dcc[0] is >= 1 and <= 127) address = dcc[0];
        else if (dcc[0] is >= 0xC0 and <= 0xE7 && length >= 3)
        {
            address = ((dcc[0] & 0x3F) << 8) | dcc[index++];
            if (address < 128) return false;
        }
        else return false;

        byte instruction = dcc[index++];
        if (index == length && (instruction & 0xF0) == 0xA0)
        {
            mask = GroupMask(9);
            value = (uint)(instruction & 15) << 9;
            return true;
        }
        if (index + 1 != length || instruction is not (0xDE or 0xDF)) return false;
        int first = instruction == 0xDE ? 13 : 21;
        mask = GroupMask(first);
        value = (uint)dcc[index] << first;
        return true;
    }

    // Some throttles report slot functions in the Intellibox A3 / D4 format.
    // D4 is shared with other messages, so require the exact function tokens.
    internal static bool TryDecodeSlot(ReadOnlySpan<byte> frame, out int slot, out uint mask, out uint value)
    {
        slot = 0;
        mask = value = 0;
        if (frame is [0xA3, var id, <= 0x0F, _])
        {
            slot = id;
            mask = GroupMask(9);
            value = (uint)frame[2] << 9;
            return true;
        }
        if (frame is not [0xD4, 0x20, _, _, _, _]) return false;
        slot = frame[2];
        uint data = frame[4];
        switch (frame[3])
        {
            case 0x08: mask = 0x7Fu << 13; value = data << 13; break;
            case 0x09: mask = 0x7Fu << 21; value = data << 21; break;
            case 0x05:
                mask = (1u << 12) | (1u << 20) | (1u << 28);
                value = ((data & 0x10) << 8) | ((data & 0x20) << 15) | ((data & 0x40) << 22);
                break;
            default: return false;
        }
        return true;
    }
}
