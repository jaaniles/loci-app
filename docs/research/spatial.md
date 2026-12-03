# Spatial writing, linking, and memory

## Similar tools

Obsidian Canvas places Markdown files and inline Markdown cards on a zoomable board. Only file-backed cards participate in Obsidian’s Backlinks. JSON Canvas 1.0 supplies positioned nodes, file references, visual groups, and directed edges. Group membership is implicit in the geometry. [Obsidian Canvas](https://obsidian.md/help/plugins/canvas), [JSON Canvas 1.0](https://jsoncanvas.org/spec/1.0/)

Heptabase separates note identity from placement. One library card can appear on several whiteboards. Its note inspector can jump to each placement, and its whiteboards support both visual sections and sub-boards. Kinopio card links open the board, scroll to the target, and highlight it. [Heptabase fundamental elements](https://wiki.heptabase.com/fundamental-elements), [Kinopio card links](https://kinopio.club/help/sharing)

Scapple lets writers place and connect notes freely, with optional background shapes for grouping. MUSE saves spatial arrangements per manuscript folder and gives manuscript order its own control. In articy:draft, connected flow nodes can represent game story or logic. These are different semantics for similar canvas gestures. [Scapple](https://www.literatureandlatte.com/scapple/overview), [MUSE Canvas](https://musewritingapp.com/manual/canvas/), [articy:draft Flow](https://www.articy.com/help/adx/UI_View_Flow.html)

## Spatial memory and semantic zoom

The method of loci is deliberate encoding. A person imagines items at distinct stops on a familiar route and mentally retraces it during recall. Dresler et al. found better word-list recall after six weeks of training than in either control group. The experiment tested trained word recall. Transfer to everyday writing and note retrieval remains untested in that study. [Dresler et al., Neuron](https://pmc.ncbi.nlm.nih.gov/articles/PMC5439266/)

Interface studies give Loci a more direct rationale for stable placement. Scarr et al. found that scaling a stable layout during window resize outperformed reflow for revisitation. Gutwin et al. compared 700 items in stable and paged layouts. Overall retrieval times were similar, with faster revisitation in the stable layout. The demonstrated benefit is re-finding familiar items under the tested conditions. [Scarr et al., CHI](https://www.csse.canterbury.ac.nz/andrew.cockburn/papers/transforms.pdf), [Gutwin et al., Graphics Interface](https://graphicsinterface.org/wp-content/uploads/gi2020-22.pdf)

Pad++ defined semantic zoom as changing an object’s representation with scale. In a two-map experiment, most participants preferred an overview, while participants navigated one map faster without it. The authors proposed that this map’s multilevel detail provided navigation cues. [Bederson and Hollan, Pad++](https://chi1995.acm.org/proceedings/shortppr/bbb_bdy.htm), [Hornbæk et al., TOCHI](https://www.cs.umd.edu/~bederson/images/pubs_pdfs/p362-hornbaek.pdf)

Cockburn and McKenzie compared 2D and 3D arrangements in document-location tasks. They found no significant spatial-memory difference between the computer interfaces. The physical 2D model performed better than its 3D counterpart. For Loci, test whether a particular landmark helps the writer recognize a place before adding a freely navigable height axis. [Evaluating spatial memory in two and three dimensions](https://ir.canterbury.ac.nz/items/6b4acfe3-7fdb-4d43-83af-639ab1972403)

## Implications for Loci

Keep note IDs independent of canvas coordinates. Preserve relative positions during viewport changes and filtering. Change the amount of text with zoom as specified in [design rule D5](../design.md#writing-on-the-map). Validate revisitation after a break and first-time lookup separately, with text search available for both tasks. [Pad++](https://chi1995.acm.org/proceedings/shortppr/bbb_bdy.htm), [Scarr et al., CHI](https://www.csse.canterbury.ac.nz/andrew.cockburn/papers/transforms.pdf), [Gutwin et al., Graphics Interface](https://graphicsinterface.org/wp-content/uploads/gi2020-22.pdf)

Let named region boundaries and proximity serve as editable context. Persist intentional references as explicit links. Spatial hypertext research found that people use proximity and appearance to express relationships, including transient ones. VIKI could infer spatial structures heuristically. Agents can cite authored links as facts about the workspace and qualify relationships inferred from proximity. [Marshall and Shipman, Hypertext](https://people.engr.tamu.edu/shipman/viki/papers/ht93/ht93.html), [Shipman and Marshall, spatial hypertext](https://cs.brown.edu/memex/ACM_HypertextTestbed/papers/37.html)
