# DMA Controller Simulator (COA Project)

An interactive **Direct Memory Access (DMA) Controller Simulator** with a Web UI and COA Assembly Language engine. Supports custom `.asm` file uploads, bulk Hex/ASCII/Decimal payload injection into I/O and RAM buffers, and cycle-accurate bus arbitration across **Burst**, **Cycle Stealing**, and **Transparent** DMA modes.

## Folder Structure

```text
dma-controller-simulator/
├── index.html          # Main UI, input loader controls, hardware diagram & memory grids
├── styles.css          # Dark-mode EDA workbench styling
├── presets.js          # Built-in COA assembly test programs
├── assembler.js        # COA assembly & bulk byte-stream parser (Hex, ASCII, Decimal)
├── simulator.js        # Cycle-accurate CPU + 8237A DMA bus arbitration engine
├── app.js              # UI event bindings, file upload handler, and timing trace
├── examples/
│   ├── io_to_ram.asm   # Peripheral-to-Memory DMA read example
│   └── ram_to_io.asm   # Memory-to-Peripheral DMA write example
└── README.md           # Documentation & instruction set reference
```

## Ways to Provide Inputs
1. **Upload `.asm` File**: Click **Upload .asm** in the Assembly Editor panel to load any local assembly source file.
2. **Bulk I/O & RAM Data Injector**: Click **Bulk I/O Input** or **Bulk RAM Input** to inject raw **Hex** (`48 45 4C 4C 4F`), **ASCII** (`HELLO DMA`), or **Decimal** (`10, 20, 30`) bytes at any offset (`0x00–0x3F`).
3. **Interactive Hex Grid**: Click any individual byte cell in the **Main Memory (RAM)** or **I/O Peripheral FIFO** grids to edit its hex value directly.
