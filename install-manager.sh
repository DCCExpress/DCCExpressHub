#!/usr/bin/env bash
set -euo pipefail
# DCCExpress Hub Manager 0.1.0-alpha.16
bundled=1
[[ ${bundled:-0} == 1 ]] || { echo 'Build install-manager.sh with npm run build:manager in web-ui.' >&2; exit 1; }
umask 077
if (( EUID != 0 )) || [[ -z ${SUDO_USER:-} || $SUDO_USER == root ]]; then
    echo "Use sudo bash install-manager.sh from your Hub account." >&2
    exit 1
fi
if ! python3 -c 'import sys,tarfile; assert sys.version_info >= (3,11) and hasattr(tarfile,"data_filter")' 2>/dev/null || [[ ! -s /etc/ssl/certs/ca-certificates.crt ]]; then
    apt-get update
    apt-get install -y python3 ca-certificates
fi
python3 -c 'import sys,tarfile; assert sys.version_info >= (3,11) and hasattr(tarfile,"data_filter")'
[[ $SUDO_UID =~ ^[0-9]+$ && $SUDO_UID == "$(id -u "$SUDO_USER")" ]]
rule="/etc/sudoers.d/dccexpress-manager-$SUDO_UID"
tmp="$(mktemp /etc/sudoers.d/.dccexpress-manager.XXXXXX)"
trap 'rm -f -- "$tmp"' EXIT
printf '#%s ALL=(root) NOPASSWD: /usr/bin/systemctl --no-block reboot, /usr/bin/systemctl --no-block poweroff\n' "$SUDO_UID" > "$tmp"
chmod 0440 "$tmp"
/usr/sbin/visudo -cf "$tmp"
mv -fT "$tmp" "$rule"
trap - EXIT
loginctl enable-linger "$SUDO_USER"
systemctl start "user@$SUDO_UID.service"
sudo -H -u "$SUDO_USER" env XDG_RUNTIME_DIR="/run/user/$SUDO_UID" /bin/bash -se <<'SETUP'
set -euo pipefail
umask 077
base="$HOME/.local/share/dccexpress-manager"
mkdir -p "$base" "$HOME/.config/systemd/user"
cd "$base"
cat > LICENSE <<'NOTICE'
                    GNU GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.

                            Preamble

  The GNU General Public License is a free, copyleft license for
software and other kinds of works.

  The licenses for most software and other practical works are designed
to take away your freedom to share and change the works.  By contrast,
the GNU General Public License is intended to guarantee your freedom to
share and change all versions of a program--to make sure it remains free
software for all its users.  We, the Free Software Foundation, use the
GNU General Public License for most of our software; it applies also to
any other work released this way by its authors.  You can apply it to
your programs, too.

  When we speak of free software, we are referring to freedom, not
price.  Our General Public Licenses are designed to make sure that you
have the freedom to distribute copies of free software (and charge for
them if you wish), that you receive source code or can get it if you
want it, that you can change the software or use pieces of it in new
free programs, and that you know you can do these things.

  To protect your rights, we need to prevent others from denying you
these rights or asking you to surrender the rights.  Therefore, you have
certain responsibilities if you distribute copies of the software, or if
you modify it: responsibilities to respect the freedom of others.

  For example, if you distribute copies of such a program, whether
gratis or for a fee, you must pass on to the recipients the same
freedoms that you received.  You must make sure that they, too, receive
or can get the source code.  And you must show them these terms so they
know their rights.

  Developers that use the GNU GPL protect your rights with two steps:
(1) assert copyright on the software, and (2) offer you this License
giving you legal permission to copy, distribute and/or modify it.

  For the developers' and authors' protection, the GPL clearly explains
that there is no warranty for this free software.  For both users' and
authors' sake, the GPL requires that modified versions be marked as
changed, so that their problems will not be attributed erroneously to
authors of previous versions.

  Some devices are designed to deny users access to install or run
modified versions of the software inside them, although the manufacturer
can do so.  This is fundamentally incompatible with the aim of
protecting users' freedom to change the software.  The systematic
pattern of such abuse occurs in the area of products for individuals to
use, which is precisely where it is most unacceptable.  Therefore, we
have designed this version of the GPL to prohibit the practice for those
products.  If such problems arise substantially in other domains, we
stand ready to extend this provision to those domains in future versions
of the GPL, as needed to protect the freedom of users.

  Finally, every program is threatened constantly by software patents.
States should not allow patents to restrict development and use of
software on general-purpose computers, but in those that do, we wish to
avoid the special danger that patents applied to a free program could
make it effectively proprietary.  To prevent this, the GPL assures that
patents cannot be used to render the program non-free.

  The precise terms and conditions for copying, distribution and
modification follow.

                       TERMS AND CONDITIONS

  0. Definitions.

  "This License" refers to version 3 of the GNU General Public License.

  "Copyright" also means copyright-like laws that apply to other kinds of
works, such as semiconductor masks.

  "The Program" refers to any copyrightable work licensed under this
License.  Each licensee is addressed as "you".  "Licensees" and
"recipients" may be individuals or organizations.

  To "modify" a work means to copy from or adapt all or part of the work
in a fashion requiring copyright permission, other than the making of an
exact copy.  The resulting work is called a "modified version" of the
earlier work or a work "based on" the earlier work.

  A "covered work" means either the unmodified Program or a work based
on the Program.

  To "propagate" a work means to do anything with it that, without
permission, would make you directly or secondarily liable for
infringement under applicable copyright law, except executing it on a
computer or modifying a private copy.  Propagation includes copying,
distribution (with or without modification), making available to the
public, and in some countries other activities as well.

  To "convey" a work means any kind of propagation that enables other
parties to make or receive copies.  Mere interaction with a user through
a computer network, with no transfer of a copy, is not conveying.

  An interactive user interface displays "Appropriate Legal Notices"
to the extent that it includes a convenient and prominently visible
feature that (1) displays an appropriate copyright notice, and (2)
tells the user that there is no warranty for the work (except to the
extent that warranties are provided), that licensees may convey the
work under this License, and how to view a copy of this License.  If
the interface presents a list of user commands or options, such as a
menu, a prominent item in the list meets this criterion.

  1. Source Code.

  The "source code" for a work means the preferred form of the work
for making modifications to it.  "Object code" means any non-source
form of a work.

  A "Standard Interface" means an interface that either is an official
standard defined by a recognized standards body, or, in the case of
interfaces specified for a particular programming language, one that
is widely used among developers working in that language.

  The "System Libraries" of an executable work include anything, other
than the work as a whole, that (a) is included in the normal form of
packaging a Major Component, but which is not part of that Major
Component, and (b) serves only to enable use of the work with that
Major Component, or to implement a Standard Interface for which an
implementation is available to the public in source code form.  A
"Major Component", in this context, means a major essential component
(kernel, window system, and so on) of the specific operating system
(if any) on which the executable work runs, or a compiler used to
produce the work, or an object code interpreter used to run it.

  The "Corresponding Source" for a work in object code form means all
the source code needed to generate, install, and (for an executable
work) run the object code and to modify the work, including scripts to
control those activities.  However, it does not include the work's
System Libraries, or general-purpose tools or generally available free
programs which are used unmodified in performing those activities but
which are not part of the work.  For example, Corresponding Source
includes interface definition files associated with source files for
the work, and the source code for shared libraries and dynamically
linked subprograms that the work is specifically designed to require,
such as by intimate data communication or control flow between those
subprograms and other parts of the work.

  The Corresponding Source need not include anything that users
can regenerate automatically from other parts of the Corresponding
Source.

  The Corresponding Source for a work in source code form is that
same work.

  2. Basic Permissions.

  All rights granted under this License are granted for the term of
copyright on the Program, and are irrevocable provided the stated
conditions are met.  This License explicitly affirms your unlimited
permission to run the unmodified Program.  The output from running a
covered work is covered by this License only if the output, given its
content, constitutes a covered work.  This License acknowledges your
rights of fair use or other equivalent, as provided by copyright law.

  You may make, run and propagate covered works that you do not
convey, without conditions so long as your license otherwise remains
in force.  You may convey covered works to others for the sole purpose
of having them make modifications exclusively for you, or provide you
with facilities for running those works, provided that you comply with
the terms of this License in conveying all material for which you do
not control copyright.  Those thus making or running the covered works
for you must do so exclusively on your behalf, under your direction
and control, on terms that prohibit them from making any copies of
your copyrighted material outside their relationship with you.

  Conveying under any other circumstances is permitted solely under
the conditions stated below.  Sublicensing is not allowed; section 10
makes it unnecessary.

  3. Protecting Users' Legal Rights From Anti-Circumvention Law.

  No covered work shall be deemed part of an effective technological
measure under any applicable law fulfilling obligations under article
11 of the WIPO copyright treaty adopted on 20 December 1996, or
similar laws prohibiting or restricting circumvention of such
measures.

  When you convey a covered work, you waive any legal power to forbid
circumvention of technological measures to the extent such circumvention
is effected by exercising rights under this License with respect to
the covered work, and you disclaim any intention to limit operation or
modification of the work as a means of enforcing, against the work's
users, your or third parties' legal rights to forbid circumvention of
technological measures.

  4. Conveying Verbatim Copies.

  You may convey verbatim copies of the Program's source code as you
receive it, in any medium, provided that you conspicuously and
appropriately publish on each copy an appropriate copyright notice;
keep intact all notices stating that this License and any
non-permissive terms added in accord with section 7 apply to the code;
keep intact all notices of the absence of any warranty; and give all
recipients a copy of this License along with the Program.

  You may charge any price or no price for each copy that you convey,
and you may offer support or warranty protection for a fee.

  5. Conveying Modified Source Versions.

  You may convey a work based on the Program, or the modifications to
produce it from the Program, in the form of source code under the
terms of section 4, provided that you also meet all of these conditions:

    a) The work must carry prominent notices stating that you modified
    it, and giving a relevant date.

    b) The work must carry prominent notices stating that it is
    released under this License and any conditions added under section
    7.  This requirement modifies the requirement in section 4 to
    "keep intact all notices".

    c) You must license the entire work, as a whole, under this
    License to anyone who comes into possession of a copy.  This
    License will therefore apply, along with any applicable section 7
    additional terms, to the whole of the work, and all its parts,
    regardless of how they are packaged.  This License gives no
    permission to license the work in any other way, but it does not
    invalidate such permission if you have separately received it.

    d) If the work has interactive user interfaces, each must display
    Appropriate Legal Notices; however, if the Program has interactive
    interfaces that do not display Appropriate Legal Notices, your
    work need not make them do so.

  A compilation of a covered work with other separate and independent
works, which are not by their nature extensions of the covered work,
and which are not combined with it such as to form a larger program,
in or on a volume of a storage or distribution medium, is called an
"aggregate" if the compilation and its resulting copyright are not
used to limit the access or legal rights of the compilation's users
beyond what the individual works permit.  Inclusion of a covered work
in an aggregate does not cause this License to apply to the other
parts of the aggregate.

  6. Conveying Non-Source Forms.

  You may convey a covered work in object code form under the terms
of sections 4 and 5, provided that you also convey the
machine-readable Corresponding Source under the terms of this License,
in one of these ways:

    a) Convey the object code in, or embodied in, a physical product
    (including a physical distribution medium), accompanied by the
    Corresponding Source fixed on a durable physical medium
    customarily used for software interchange.

    b) Convey the object code in, or embodied in, a physical product
    (including a physical distribution medium), accompanied by a
    written offer, valid for at least three years and valid for as
    long as you offer spare parts or customer support for that product
    model, to give anyone who possesses the object code either (1) a
    copy of the Corresponding Source for all the software in the
    product that is covered by this License, on a durable physical
    medium customarily used for software interchange, for a price no
    more than your reasonable cost of physically performing this
    conveying of source, or (2) access to copy the
    Corresponding Source from a network server at no charge.

    c) Convey individual copies of the object code with a copy of the
    written offer to provide the Corresponding Source.  This
    alternative is allowed only occasionally and noncommercially, and
    only if you received the object code with such an offer, in accord
    with subsection 6b.

    d) Convey the object code by offering access from a designated
    place (gratis or for a charge), and offer equivalent access to the
    Corresponding Source in the same way through the same place at no
    further charge.  You need not require recipients to copy the
    Corresponding Source along with the object code.  If the place to
    copy the object code is a network server, the Corresponding Source
    may be on a different server (operated by you or a third party)
    that supports equivalent copying facilities, provided you maintain
    clear directions next to the object code saying where to find the
    Corresponding Source.  Regardless of what server hosts the
    Corresponding Source, you remain obligated to ensure that it is
    available for as long as needed to satisfy these requirements.

    e) Convey the object code using peer-to-peer transmission, provided
    you inform other peers where the object code and Corresponding
    Source of the work are being offered to the general public at no
    charge under subsection 6d.

  A separable portion of the object code, whose source code is excluded
from the Corresponding Source as a System Library, need not be
included in conveying the object code work.

  A "User Product" is either (1) a "consumer product", which means any
tangible personal property which is normally used for personal, family,
or household purposes, or (2) anything designed or sold for incorporation
into a dwelling.  In determining whether a product is a consumer product,
doubtful cases shall be resolved in favor of coverage.  For a particular
product received by a particular user, "normally used" refers to a
typical or common use of that class of product, regardless of the status
of the particular user or of the way in which the particular user
actually uses, or expects or is expected to use, the product.  A product
is a consumer product regardless of whether the product has substantial
commercial, industrial or non-consumer uses, unless such uses represent
the only significant mode of use of the product.

  "Installation Information" for a User Product means any methods,
procedures, authorization keys, or other information required to install
and execute modified versions of a covered work in that User Product from
a modified version of its Corresponding Source.  The information must
suffice to ensure that the continued functioning of the modified object
code is in no case prevented or interfered with solely because
modification has been made.

  If you convey an object code work under this section in, or with, or
specifically for use in, a User Product, and the conveying occurs as
part of a transaction in which the right of possession and use of the
User Product is transferred to the recipient in perpetuity or for a
fixed term (regardless of how the transaction is characterized), the
Corresponding Source conveyed under this section must be accompanied
by the Installation Information.  But this requirement does not apply
if neither you nor any third party retains the ability to install
modified object code on the User Product (for example, the work has
been installed in ROM).

  The requirement to provide Installation Information does not include a
requirement to continue to provide support service, warranty, or updates
for a work that has been modified or installed by the recipient, or for
the User Product in which it has been modified or installed.  Access to a
network may be denied when the modification itself materially and
adversely affects the operation of the network or violates the rules and
protocols for communication across the network.

  Corresponding Source conveyed, and Installation Information provided,
in accord with this section must be in a format that is publicly
documented (and with an implementation available to the public in
source code form), and must require no special password or key for
unpacking, reading or copying.

  7. Additional Terms.

  "Additional permissions" are terms that supplement the terms of this
License by making exceptions from one or more of its conditions.
Additional permissions that are applicable to the entire Program shall
be treated as though they were included in this License, to the extent
that they are valid under applicable law.  If additional permissions
apply only to part of the Program, that part may be used separately
under those permissions, but the entire Program remains governed by
this License without regard to the additional permissions.

  When you convey a copy of a covered work, you may at your option
remove any additional permissions from that copy, or from any part of
it.  (Additional permissions may be written to require their own
removal in certain cases when you modify the work.)  You may place
additional permissions on material, added by you to a covered work,
for which you have or can give appropriate copyright permission.

  Notwithstanding any other provision of this License, for material you
add to a covered work, you may (if authorized by the copyright holders of
that material) supplement the terms of this License with terms:

    a) Disclaiming warranty or limiting liability differently from the
    terms of sections 15 and 16 of this License; or

    b) Requiring preservation of specified reasonable legal notices or
    author attributions in that material or in the Appropriate Legal
    Notices displayed by works containing it; or

    c) Prohibiting misrepresentation of the origin of that material, or
    requiring that modified versions of such material be marked in
    reasonable ways as different from the original version; or

    d) Limiting the use for publicity purposes of names of licensors or
    authors of the material; or

    e) Declining to grant rights under trademark law for use of some
    trade names, trademarks, or service marks; or

    f) Requiring indemnification of licensors and authors of that
    material by anyone who conveys the material (or modified versions of
    it) with contractual assumptions of liability to the recipient, for
    any liability that these contractual assumptions directly impose on
    those licensors and authors.

  All other non-permissive additional terms are considered "further
restrictions" within the meaning of section 10.  If the Program as you
received it, or any part of it, contains a notice stating that it is
governed by this License along with a term that is a further
restriction, you may remove that term.  If a license document contains
a further restriction but permits relicensing or conveying under this
License, you may add to a covered work material governed by the terms
of that license document, provided that the further restriction does
not survive such relicensing or conveying.

  If you add terms to a covered work in accord with this section, you
must place, in the relevant source files, a statement of the
additional terms that apply to those files, or a notice indicating
where to find the applicable terms.

  Additional terms, permissive or non-permissive, may be stated in the
form of a separately written license, or stated as exceptions;
the above requirements apply either way.

  8. Termination.

  You may not propagate or modify a covered work except as expressly
provided under this License.  Any attempt otherwise to propagate or
modify it is void, and will automatically terminate your rights under
this License (including any patent licenses granted under the third
paragraph of section 11).

  However, if you cease all violation of this License, then your
license from a particular copyright holder is reinstated (a)
provisionally, unless and until the copyright holder explicitly and
finally terminates your license, and (b) permanently, if the copyright
holder fails to notify you of the violation by some reasonable means
prior to 60 days after the cessation.

  Moreover, your license from a particular copyright holder is
reinstated permanently if the copyright holder notifies you of the
violation by some reasonable means, this is the first time you have
received notice of violation of this License (for any work) from that
copyright holder, and you cure the violation prior to 30 days after
your receipt of the notice.

  Termination of your rights under this section does not terminate the
licenses of parties who have received copies or rights from you under
this License.  If your rights have been terminated and not permanently
reinstated, you do not qualify to receive new licenses for the same
material under section 10.

  9. Acceptance Not Required for Having Copies.

  You are not required to accept this License in order to receive or
run a copy of the Program.  Ancillary propagation of a covered work
occurring solely as a consequence of using peer-to-peer transmission
to receive a copy likewise does not require acceptance.  However,
nothing other than this License grants you permission to propagate or
modify any covered work.  These actions infringe copyright if you do
not accept this License.  Therefore, by modifying or propagating a
covered work, you indicate your acceptance of this License to do so.

  10. Automatic Licensing of Downstream Recipients.

  Each time you convey a covered work, the recipient automatically
receives a license from the original licensors, to run, modify and
propagate that work, subject to this License.  You are not responsible
for enforcing compliance by third parties with this License.

  An "entity transaction" is a transaction transferring control of an
organization, or substantially all assets of one, or subdividing an
organization, or merging organizations.  If propagation of a covered
work results from an entity transaction, each party to that
transaction who receives a copy of the work also receives whatever
licenses to the work the party's predecessor in interest had or could
give under the previous paragraph, plus a right to possession of the
Corresponding Source of the work from the predecessor in interest, if
the predecessor has it or can get it with reasonable efforts.

  You may not impose any further restrictions on the exercise of the
rights granted or affirmed under this License.  For example, you may
not impose a license fee, royalty, or other charge for exercise of
rights granted under this License, and you may not initiate litigation
(including a cross-claim or counterclaim in a lawsuit) alleging that
any patent claim is infringed by making, using, selling, offering for
sale, or importing the Program or any portion of it.

  11. Patents.

  A "contributor" is a copyright holder who authorizes use under this
License of the Program or a work on which the Program is based.  The
work thus licensed is called the contributor's "contributor version".

  A contributor's "essential patent claims" are all patent claims
owned or controlled by the contributor, whether already acquired or
hereafter acquired, that would be infringed by some manner, permitted
by this License, of making, using, or selling its contributor version,
but do not include claims that would be infringed only as a
consequence of further modification of the contributor version.  For
purposes of this definition, "control" includes the right to grant
patent sublicenses in a manner consistent with the requirements of
this License.

  Each contributor grants you a non-exclusive, worldwide, royalty-free
patent license under the contributor's essential patent claims, to
make, use, sell, offer for sale, import and otherwise run, modify and
propagate the contents of its contributor version.

  In the following three paragraphs, a "patent license" is any express
agreement or commitment, however denominated, not to enforce a patent
(such as an express permission to practice a patent or covenant not to
sue for patent infringement).  To "grant" such a patent license to a
party means to make such an agreement or commitment not to enforce a
patent against the party.

  If you convey a covered work, knowingly relying on a patent license,
and the Corresponding Source of the work is not available for anyone
to copy, free of charge and under the terms of this License, through a
publicly available network server or other readily accessible means,
then you must either (1) cause the Corresponding Source to be so
available, or (2) arrange to deprive yourself of the benefit of the
patent license for this particular work, or (3) arrange, in a manner
consistent with the requirements of this License, to extend the patent
license to downstream recipients.  "Knowingly relying" means you have
actual knowledge that, but for the patent license, your conveying the
covered work in a country, or your recipient's use of the covered work
in a country, would infringe one or more identifiable patents in that
country that you have reason to believe are valid.

  If, pursuant to or in connection with a single transaction or
arrangement, you convey, or propagate by procuring conveyance of, a
covered work, and grant a patent license to some of the parties
receiving the covered work authorizing them to use, propagate, modify
or convey a specific copy of the covered work, then the patent license
you grant is automatically extended to all recipients of the covered
work and works based on it.

  A patent license is "discriminatory" if it does not include within
the scope of its coverage, prohibits the exercise of, or is
conditioned on the non-exercise of one or more of the rights that are
specifically granted under this License.  You may not convey a covered
work if you are a party to an arrangement with a third party that is
in the business of distributing software, under which you make payment
to the third party based on the extent of your activity of conveying
the work, and under which the third party grants, to any of the
parties who would receive the covered work from you, a discriminatory
patent license (a) in connection with copies of the covered work
conveyed by you (or copies made from those copies), or (b) primarily
for and in connection with specific products or compilations that
contain the covered work, unless you entered into that arrangement,
or that patent license was granted, prior to 28 March 2007.

  Nothing in this License shall be construed as excluding or limiting
any implied license or other defenses to infringement that may
otherwise be available to you under applicable patent law.

  12. No Surrender of Others' Freedom.

  If conditions are imposed on you (whether by court order, agreement or
otherwise) that contradict the conditions of this License, they do not
excuse you from the conditions of this License.  If you cannot convey a
covered work so as to satisfy simultaneously your obligations under this
License and any other pertinent obligations, then as a consequence you may
not convey it at all.  For example, if you agree to terms that obligate you
to collect a royalty for further conveying from those to whom you convey
the Program, the only way you could satisfy both those terms and this
License would be to refrain entirely from conveying the Program.

  13. Use with the GNU Affero General Public License.

  Notwithstanding any other provision of this License, you have
permission to link or combine any covered work with a work licensed
under version 3 of the GNU Affero General Public License into a single
combined work, and to convey the resulting work.  The terms of this
License will continue to apply to the part which is the covered work,
but the special requirements of the GNU Affero General Public License,
section 13, concerning interaction through a network will apply to the
combination as such.

  14. Revised Versions of this License.

  The Free Software Foundation may publish revised and/or new versions of
the GNU General Public License from time to time.  Such new versions will
be similar in spirit to the present version, but may differ in detail to
address new problems or concerns.

  Each version is given a distinguishing version number.  If the
Program specifies that a certain numbered version of the GNU General
Public License "or any later version" applies to it, you have the
option of following the terms and conditions either of that numbered
version or of any later version published by the Free Software
Foundation.  If the Program does not specify a version number of the
GNU General Public License, you may choose any version ever published
by the Free Software Foundation.

  If the Program specifies that a proxy can decide which future
versions of the GNU General Public License can be used, that proxy's
public statement of acceptance of a version permanently authorizes you
to choose that version for the Program.

  Later license versions may give you additional or different
permissions.  However, no additional obligations are imposed on any
author or copyright holder as a result of your choosing to follow a
later version.

  15. Disclaimer of Warranty.

  THERE IS NO WARRANTY FOR THE PROGRAM, TO THE EXTENT PERMITTED BY
APPLICABLE LAW.  EXCEPT WHEN OTHERWISE STATED IN WRITING THE COPYRIGHT
HOLDERS AND/OR OTHER PARTIES PROVIDE THE PROGRAM "AS IS" WITHOUT WARRANTY
OF ANY KIND, EITHER EXPRESSED OR IMPLIED, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE.  THE ENTIRE RISK AS TO THE QUALITY AND PERFORMANCE OF THE PROGRAM
IS WITH YOU.  SHOULD THE PROGRAM PROVE DEFECTIVE, YOU ASSUME THE COST OF
ALL NECESSARY SERVICING, REPAIR OR CORRECTION.

  16. Limitation of Liability.

  IN NO EVENT UNLESS REQUIRED BY APPLICABLE LAW OR AGREED TO IN WRITING
WILL ANY COPYRIGHT HOLDER, OR ANY OTHER PARTY WHO MODIFIES AND/OR CONVEYS
THE PROGRAM AS PERMITTED ABOVE, BE LIABLE TO YOU FOR DAMAGES, INCLUDING ANY
GENERAL, SPECIAL, INCIDENTAL OR CONSEQUENTIAL DAMAGES ARISING OUT OF THE
USE OR INABILITY TO USE THE PROGRAM (INCLUDING BUT NOT LIMITED TO LOSS OF
DATA OR DATA BEING RENDERED INACCURATE OR LOSSES SUSTAINED BY YOU OR THIRD
PARTIES OR A FAILURE OF THE PROGRAM TO OPERATE WITH ANY OTHER PROGRAMS),
EVEN IF SUCH HOLDER OR OTHER PARTY HAS BEEN ADVISED OF THE POSSIBILITY OF
SUCH DAMAGES.

  17. Interpretation of Sections 15 and 16.

  If the disclaimer of warranty and limitation of liability provided
above cannot be given local legal effect according to their terms,
reviewing courts shall apply local law that most closely approximates
an absolute waiver of all civil liability in connection with the
Program, unless a warranty or assumption of liability accompanies a
copy of the Program in return for a fee.

                     END OF TERMS AND CONDITIONS

            How to Apply These Terms to Your New Programs

  If you develop a new program, and you want it to be of the greatest
possible use to the public, the best way to achieve this is to make it
free software which everyone can redistribute and change under these terms.

  To do so, attach the following notices to the program.  It is safest
to attach them to the start of each source file to most effectively
state the exclusion of warranty; and each file should have at least
the "copyright" line and a pointer to where the full notice is found.

    <one line to give the program's name and a brief idea of what it does.>
    Copyright (C) <year>  <name of author>

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see <https://www.gnu.org/licenses/>.

Also add information on how to contact you by electronic and paper mail.

  If the program does terminal interaction, make it output a short
notice like this when it starts in an interactive mode:

    <program>  Copyright (C) <year>  <name of author>
    This program comes with ABSOLUTELY NO WARRANTY; for details type `show w'.
    This is free software, and you are welcome to redistribute it
    under certain conditions; type `show c' for details.

The hypothetical commands `show w' and `show c' should show the appropriate
parts of the General Public License.  Of course, your program's commands
might be different; for a GUI interface, you would use an "about box".

  You should also get your employer (if you work as a programmer) or school,
if any, to sign a "copyright disclaimer" for the program, if necessary.
For more information on this, and how to apply and follow the GNU GPL, see
<https://www.gnu.org/licenses/>.

  The GNU General Public License does not permit incorporating your program
into proprietary programs.  If your program is a subroutine library, you
may consider it more useful to permit linking proprietary applications with
the library.  If this is what you want to do, use the GNU Lesser General
Public License instead of this License.  But first, please read
<https://www.gnu.org/licenses/why-not-lgpl.html>.

NOTICE
cat > THIRD_PARTY_NOTICES.md <<'NOTICE'
# Third-party notices

DCCExpressHub uses [GPL v3.0](LICENSE). Third-party works retain their own terms. See [Credits](CREDITS.md) for railway documentation, design influences and artwork provenance.

## Web interface

This inventory covers non-development entries in the web UI lockfile, including transitive dependencies and type packages. Actual bundles vary by platform. Identical texts are grouped. For MIT packages without bundled license files, attribution follows the upstream [uiw](https://github.com/uiwjs/react-codemirror/blob/master/LICENSE) and [react-remove-scroll-bar](https://github.com/theKashey/react-remove-scroll-bar/blob/master/LICENSE) notices.

### @babel/runtime@7.29.7 · MIT

~~~~text
MIT License

Copyright (c) 2014-present Sebastian McKenzie and other contributors

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### @codemirror/autocomplete@6.20.3, @codemirror/commands@6.11.0, @codemirror/lang-javascript@6.2.5, @codemirror/language@6.12.4, @codemirror/lint@6.9.7, @codemirror/search@6.7.2, @codemirror/state@6.7.4, @codemirror/theme-one-dark@6.1.3, @codemirror/view@6.43.11, codemirror@6.0.2 · MIT

~~~~text
MIT License

Copyright (C) 2018-2021 by Marijn Haverbeke <marijn@haverbeke.berlin> and others

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
~~~~

### @floating-ui/core@1.8.0, @floating-ui/dom@1.8.0, @floating-ui/react@0.27.20, @floating-ui/react-dom@2.1.9, @floating-ui/utils@0.2.12 · MIT

~~~~text
MIT License

Copyright (c) 2021-present Floating UI contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### @lezer/common@1.5.2, @lezer/highlight@1.2.3, @lezer/javascript@1.5.4, @lezer/lr@1.4.10 · MIT

~~~~text
MIT License

Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
~~~~

### @mantine/core@9.6.0, @mantine/hooks@9.6.0, @mantine/notifications@9.6.0, @mantine/store@9.6.0 · MIT

~~~~text
MIT License

Copyright (c) 2021 Vitaly Rtishchev

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### @marijn/find-cluster-break@1.0.4 · MIT

~~~~text
MIT License

Copyright (C) 2024 by Marijn Haverbeke <marijn@haverbeke.berlin>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
~~~~

### @tabler/icons@3.46.0, @tabler/icons-react@3.46.0 · MIT

~~~~text
MIT License

Copyright (c) 2020-2026 Paweł Kuna

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### @types/d3-color@3.1.3, @types/d3-drag@3.0.7, @types/d3-interpolate@3.0.4, @types/d3-selection@3.0.11, @types/d3-transition@3.0.9, @types/d3-zoom@3.0.8, @types/react@19.2.18, @types/react-dom@19.2.7 · MIT

~~~~text
MIT License

    Copyright (c) Microsoft Corporation.

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE
~~~~

### @uiw/codemirror-extensions-basic-setup@4.25.11, @uiw/react-codemirror@4.25.11 · MIT

~~~~text
MIT License

Copyright (c) 2021 uiw

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### @xyflow/react@12.11.2, @xyflow/system@0.0.79 · MIT

~~~~text
MIT License

Copyright (c) 2019-2025 webkid GmbH

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### classcat@5.0.5 · MIT

~~~~text
Copyright © Jorge Bucaran <<https://jorgebucaran.com>>

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the 'Software'), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED 'AS IS', WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### clsx@2.1.1 · MIT

~~~~text
MIT License

Copyright (c) Luke Edwards <luke.edwards05@gmail.com> (lukeed.com)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### crelt@1.0.7 · MIT

~~~~text
Copyright (C) 2020 by Marijn Haverbeke <marijn@haverbeke.berlin>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
~~~~

### csstype@3.2.3 · MIT

~~~~text
Copyright (c) 2017-2018 Fredrik Nicol

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### d3-color@3.1.0 · ISC

~~~~text
Copyright 2010-2022 Mike Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
~~~~

### d3-dispatch@3.0.1, d3-drag@3.0.0, d3-interpolate@3.0.1, d3-selection@3.0.0, d3-timer@3.0.1, d3-transition@3.0.1, d3-zoom@3.0.0 · ISC

~~~~text
Copyright 2010-2021 Mike Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
~~~~

### d3-ease@3.0.1 · BSD-3-Clause

~~~~text
Copyright 2010-2021 Mike Bostock
Copyright 2001 Robert Penner
All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the author nor the names of contributors may be used to
  endorse or promote products derived from this software without specific prior
  written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
~~~~

### detect-node-es@1.1.0 · MIT

~~~~text
MIT License

Copyright (c) 2017 Ilya Kantor

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### dom-helpers@5.2.1 · MIT

~~~~text
The MIT License (MIT)

Copyright (c) 2015 Jason Quense

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### get-nonce@1.0.1 · MIT

~~~~text
MIT License

Copyright (c) 2020 Anton Korzunov

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### html-parse-stringify@4.0.1 · MIT

~~~~text
MIT License

Copyright (c) 2025 Henrik Joreteg <henrik@joreteg.com>
Copyright (c) 2026-present i18next (https://github.com/i18next)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### i18next@26.4.2 · MIT

~~~~text
The MIT License (MIT)

Copyright (c) 2011-present i18next

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### js-tokens@4.0.0 · MIT

~~~~text
The MIT License (MIT)

Copyright (c) 2014, 2015, 2016, 2017, 2018 Simon Lydell

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
~~~~

### loose-envify@1.4.0 · MIT

~~~~text
The MIT License (MIT)

Copyright (c) 2015 Andres Suarez <zertosh@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
~~~~

### modern-screenshot@4.7.0 · MIT

~~~~text
The MIT License (MIT)

Copyright (c) 2021-present wxm

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### object-assign@4.1.1 · MIT

~~~~text
The MIT License (MIT)

Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (sindresorhus.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
~~~~

### prettier@3.9.6 · MIT

~~~~text
Copyright © James Long and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### prop-types@15.8.1 · MIT

~~~~text
MIT License

Copyright (c) 2013-present, Facebook, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### react@19.2.8, react-dom@19.2.8, scheduler@0.27.0, use-sync-external-store@1.6.0 · MIT

~~~~text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### react-i18next@17.0.13 · MIT

~~~~text
The MIT License (MIT)

Copyright (c) 2015-present i18next

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### react-is@16.13.1 · MIT

~~~~text
MIT License

Copyright (c) Facebook, Inc. and its affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### react-number-format@5.4.5 · MIT

~~~~text
MIT License

Copyright (c) 2020-present Sudhanshu Yadav

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### react-remove-scroll@2.7.2, react-style-singleton@2.2.3, use-callback-ref@1.3.3, use-sidecar@1.1.3 · MIT

~~~~text
MIT License

Copyright (c) 2017 Anton Korzunov

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### react-remove-scroll-bar@2.3.8 · MIT

~~~~text
MIT License

Copyright (c) 2025 Anton Korzunov <thekashey@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### react-transition-group@4.4.5 · BSD-3-Clause

~~~~text
BSD 3-Clause License

Copyright (c) 2018, React Community
Forked from React (https://github.com/facebook/react) Copyright 2013-present, Facebook, Inc.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its
  contributors may be used to endorse or promote products derived from
  this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
~~~~

### style-mod@4.1.3 · MIT

~~~~text
Copyright (C) 2018 by Marijn Haverbeke <marijn@haverbeke.berlin> and others

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
~~~~

### tabbable@6.5.0 · MIT

~~~~text
The MIT License (MIT)

Copyright (c) 2015 David Clark

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

### tagged-tag@1.0.0 · MIT

~~~~text
MIT License

Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### tslib@2.8.1 · 0BSD

~~~~text
Copyright (c) Microsoft Corporation.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
~~~~

### type-fest@5.9.0 · (MIT OR CC0-1.0)

~~~~text
MIT License

Copyright (c) Sindre Sorhus <sindresorhus@gmail.com> (https://sindresorhus.com)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Creative Commons Legal Code

CC0 1.0 Universal

    CREATIVE COMMONS CORPORATION IS NOT A LAW FIRM AND DOES NOT PROVIDE
    LEGAL SERVICES. DISTRIBUTION OF THIS DOCUMENT DOES NOT CREATE AN
    ATTORNEY-CLIENT RELATIONSHIP. CREATIVE COMMONS PROVIDES THIS
    INFORMATION ON AN "AS-IS" BASIS. CREATIVE COMMONS MAKES NO WARRANTIES
    REGARDING THE USE OF THIS DOCUMENT OR THE INFORMATION OR WORKS
    PROVIDED HEREUNDER, AND DISCLAIMS LIABILITY FOR DAMAGES RESULTING FROM
    THE USE OF THIS DOCUMENT OR THE INFORMATION OR WORKS PROVIDED
    HEREUNDER.

Statement of Purpose

The laws of most jurisdictions throughout the world automatically confer
exclusive Copyright and Related Rights (defined below) upon the creator
and subsequent owner(s) (each and all, an "owner") of an original work of
authorship and/or a database (each, a "Work").

Certain owners wish to permanently relinquish those rights to a Work for
the purpose of contributing to a commons of creative, cultural and
scientific works ("Commons") that the public can reliably and without fear
of later claims of infringement build upon, modify, incorporate in other
works, reuse and redistribute as freely as possible in any form whatsoever
and for any purposes, including without limitation commercial purposes.
These owners may contribute to the Commons to promote the ideal of a free
culture and the further production of creative, cultural and scientific
works, or to gain reputation or greater distribution for their Work in
part through the use and efforts of others.

For these and/or other purposes and motivations, and without any
expectation of additional consideration or compensation, the person
associating CC0 with a Work (the "Affirmer"), to the extent that he or she
is an owner of Copyright and Related Rights in the Work, voluntarily
elects to apply CC0 to the Work and publicly distribute the Work under its
terms, with knowledge of his or her Copyright and Related Rights in the
Work and the meaning and intended legal effect of CC0 on those rights.

1. Copyright and Related Rights. A Work made available under CC0 may be
protected by copyright and related or neighboring rights ("Copyright and
Related Rights"). Copyright and Related Rights include, but are not
limited to, the following:

  i. the right to reproduce, adapt, distribute, perform, display,
     communicate, and translate a Work;
 ii. moral rights retained by the original author(s) and/or performer(s);
iii. publicity and privacy rights pertaining to a person's image or
     likeness depicted in a Work;
 iv. rights protecting against unfair competition in regards to a Work,
     subject to the limitations in paragraph 4(a), below;
  v. rights protecting the extraction, dissemination, use and reuse of data
     in a Work;
 vi. database rights (such as those arising under Directive 96/9/EC of the
     European Parliament and of the Council of 11 March 1996 on the legal
     protection of databases, and under any national implementation
     thereof, including any amended or successor version of such
     directive); and
vii. other similar, equivalent or corresponding rights throughout the
     world based on applicable law or treaty, and any national
     implementations thereof.

2. Waiver. To the greatest extent permitted by, but not in contravention
of, applicable law, Affirmer hereby overtly, fully, permanently,
irrevocably and unconditionally waives, abandons, and surrenders all of
Affirmer's Copyright and Related Rights and associated claims and causes
of action, whether now known or unknown (including existing as well as
future claims and causes of action), in the Work (i) in all territories
worldwide, (ii) for the maximum duration provided by applicable law or
treaty (including future time extensions), (iii) in any current or future
medium and for any number of copies, and (iv) for any purpose whatsoever,
including without limitation commercial, advertising or promotional
purposes (the "Waiver"). Affirmer makes the Waiver for the benefit of each
member of the public at large and to the detriment of Affirmer's heirs and
successors, fully intending that such Waiver shall not be subject to
revocation, rescission, cancellation, termination, or any other legal or
equitable action to disrupt the quiet enjoyment of the Work by the public
as contemplated by Affirmer's express Statement of Purpose.

3. Public License Fallback. Should any part of the Waiver for any reason
be judged legally invalid or ineffective under applicable law, then the
Waiver shall be preserved to the maximum extent permitted taking into
account Affirmer's express Statement of Purpose. In addition, to the
extent the Waiver is so judged Affirmer hereby grants to each affected
person a royalty-free, non transferable, non sublicensable, non exclusive,
irrevocable and unconditional license to exercise Affirmer's Copyright and
Related Rights in the Work (i) in all territories worldwide, (ii) for the
maximum duration provided by applicable law or treaty (including future
time extensions), (iii) in any current or future medium and for any number
of copies, and (iv) for any purpose whatsoever, including without
limitation commercial, advertising or promotional purposes (the
"License"). The License shall be deemed effective as of the date CC0 was
applied by Affirmer to the Work. Should any part of the License for any
reason be judged legally invalid or ineffective under applicable law, such
partial invalidity or ineffectiveness shall not invalidate the remainder
of the License, and in such case Affirmer hereby affirms that he or she
will not (i) exercise any of his or her remaining Copyright and Related
Rights in the Work or (ii) assert any associated claims and causes of
action with respect to the Work, in either case contrary to Affirmer's
express Statement of Purpose.

4. Limitations and Disclaimers.

 a. No trademark or patent rights held by Affirmer are waived, abandoned,
    surrendered, licensed or otherwise affected by this document.
 b. Affirmer offers the Work as-is and makes no representations or
    warranties of any kind concerning the Work, express, implied,
    statutory or otherwise, including without limitation warranties of
    title, merchantability, fitness for a particular purpose, non
    infringement, or the absence of latent or other defects, accuracy, or
    the present or absence of errors, whether or not discoverable, all to
    the greatest extent permissible under applicable law.
 c. Affirmer disclaims responsibility for clearing rights of other persons
    that may apply to the Work or any use thereof, including without
    limitation any person's Copyright and Related Rights in the Work.
    Further, Affirmer disclaims responsibility for obtaining any necessary
    consents, permissions or other rights required for any use of the
    Work.
 d. Affirmer understands and acknowledges that Creative Commons is not a
    party to this document and has no duty or obligation with respect to
    this CC0 or use of the Work.
~~~~

### typescript@6.0.3 · Apache-2.0

~~~~text
Apache License

Version 2.0, January 2004

http://www.apache.org/licenses/

TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

1. Definitions.

"License" shall mean the terms and conditions for use, reproduction, and distribution as defined by Sections 1 through 9 of this document.

"Licensor" shall mean the copyright owner or entity authorized by the copyright owner that is granting the License.

"Legal Entity" shall mean the union of the acting entity and all other entities that control, are controlled by, or are under common control with that entity. For the purposes of this definition, "control" means (i) the power, direct or indirect, to cause the direction or management of such entity, whether by contract or otherwise, or (ii) ownership of fifty percent (50%) or more of the outstanding shares, or (iii) beneficial ownership of such entity.

"You" (or "Your") shall mean an individual or Legal Entity exercising permissions granted by this License.

"Source" form shall mean the preferred form for making modifications, including but not limited to software source code, documentation source, and configuration files.

"Object" form shall mean any form resulting from mechanical transformation or translation of a Source form, including but not limited to compiled object code, generated documentation, and conversions to other media types.

"Work" shall mean the work of authorship, whether in Source or Object form, made available under the License, as indicated by a copyright notice that is included in or attached to the work (an example is provided in the Appendix below).

"Derivative Works" shall mean any work, whether in Source or Object form, that is based on (or derived from) the Work and for which the editorial revisions, annotations, elaborations, or other modifications represent, as a whole, an original work of authorship. For the purposes of this License, Derivative Works shall not include works that remain separable from, or merely link (or bind by name) to the interfaces of, the Work and Derivative Works thereof.

"Contribution" shall mean any work of authorship, including the original version of the Work and any modifications or additions to that Work or Derivative Works thereof, that is intentionally submitted to Licensor for inclusion in the Work by the copyright owner or by an individual or Legal Entity authorized to submit on behalf of the copyright owner. For the purposes of this definition, "submitted" means any form of electronic, verbal, or written communication sent to the Licensor or its representatives, including but not limited to communication on electronic mailing lists, source code control systems, and issue tracking systems that are managed by, or on behalf of, the Licensor for the purpose of discussing and improving the Work, but excluding communication that is conspicuously marked or otherwise designated in writing by the copyright owner as "Not a Contribution."

"Contributor" shall mean Licensor and any individual or Legal Entity on behalf of whom a Contribution has been received by Licensor and subsequently incorporated within the Work.

2. Grant of Copyright License. Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license to reproduce, prepare Derivative Works of, publicly display, publicly perform, sublicense, and distribute the Work and such Derivative Works in Source or Object form.

3. Grant of Patent License. Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable (except as stated in this section) patent license to make, have made, use, offer to sell, sell, import, and otherwise transfer the Work, where such license applies only to those patent claims licensable by such Contributor that are necessarily infringed by their Contribution(s) alone or by combination of their Contribution(s) with the Work to which such Contribution(s) was submitted. If You institute patent litigation against any entity (including a cross-claim or counterclaim in a lawsuit) alleging that the Work or a Contribution incorporated within the Work constitutes direct or contributory patent infringement, then any patent licenses granted to You under this License for that Work shall terminate as of the date such litigation is filed.

4. Redistribution. You may reproduce and distribute copies of the Work or Derivative Works thereof in any medium, with or without modifications, and in Source or Object form, provided that You meet the following conditions:

You must give any other recipients of the Work or Derivative Works a copy of this License; and

You must cause any modified files to carry prominent notices stating that You changed the files; and

You must retain, in the Source form of any Derivative Works that You distribute, all copyright, patent, trademark, and attribution notices from the Source form of the Work, excluding those notices that do not pertain to any part of the Derivative Works; and

If the Work includes a "NOTICE" text file as part of its distribution, then any Derivative Works that You distribute must include a readable copy of the attribution notices contained within such NOTICE file, excluding those notices that do not pertain to any part of the Derivative Works, in at least one of the following places: within a NOTICE text file distributed as part of the Derivative Works; within the Source form or documentation, if provided along with the Derivative Works; or, within a display generated by the Derivative Works, if and wherever such third-party notices normally appear. The contents of the NOTICE file are for informational purposes only and do not modify the License. You may add Your own attribution notices within Derivative Works that You distribute, alongside or as an addendum to the NOTICE text from the Work, provided that such additional attribution notices cannot be construed as modifying the License. You may add Your own copyright statement to Your modifications and may provide additional or different license terms and conditions for use, reproduction, or distribution of Your modifications, or for any such Derivative Works as a whole, provided Your use, reproduction, and distribution of the Work otherwise complies with the conditions stated in this License.

5. Submission of Contributions. Unless You explicitly state otherwise, any Contribution intentionally submitted for inclusion in the Work by You to the Licensor shall be under the terms and conditions of this License, without any additional terms or conditions. Notwithstanding the above, nothing herein shall supersede or modify the terms of any separate license agreement you may have executed with Licensor regarding such Contributions.

6. Trademarks. This License does not grant permission to use the trade names, trademarks, service marks, or product names of the Licensor, except as required for reasonable and customary use in describing the origin of the Work and reproducing the content of the NOTICE file.

7. Disclaimer of Warranty. Unless required by applicable law or agreed to in writing, Licensor provides the Work (and each Contributor provides its Contributions) on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied, including, without limitation, any warranties or conditions of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A PARTICULAR PURPOSE. You are solely responsible for determining the appropriateness of using or redistributing the Work and assume any risks associated with Your exercise of permissions under this License.

8. Limitation of Liability. In no event and under no legal theory, whether in tort (including negligence), contract, or otherwise, unless required by applicable law (such as deliberate and grossly negligent acts) or agreed to in writing, shall any Contributor be liable to You for damages, including any direct, indirect, special, incidental, or consequential damages of any character arising as a result of this License or out of the use or inability to use the Work (including but not limited to damages for loss of goodwill, work stoppage, computer failure or malfunction, or any and all other commercial damages or losses), even if such Contributor has been advised of the possibility of such damages.

9. Accepting Warranty or Additional Liability. While redistributing the Work or Derivative Works thereof, You may choose to offer, and charge a fee for, acceptance of support, warranty, indemnity, or other liability obligations and/or rights consistent with this License. However, in accepting such obligations, You may act only on Your own behalf and on Your sole responsibility, not on behalf of any other Contributor, and only if You agree to indemnify, defend, and hold each Contributor harmless for any liability incurred by, or claims asserted against, such Contributor by reason of your accepting any such warranty or additional liability.

END OF TERMS AND CONDITIONS
~~~~

### w3c-keyname@2.2.8 · MIT

~~~~text
Copyright (C) 2016 by Marijn Haverbeke <marijn@haverbeke.berlin> and others

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
~~~~

### zustand@4.5.7 · MIT

~~~~text
MIT License

Copyright (c) 2019 Paul Henschel

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

## .NET, Windows and Android

Versions come from the restored desktop, runtime, server and Android projects. Target-specific dependencies can differ between releases. The linked NuGet pages provide the terms for each package. Platform runtime distributions and SDKs carry additional notices.

Package | License | Notice
---|---|---
[Acornima/1.7.0](https://www.nuget.org/packages/Acornima/1.7.0) | BSD-3-Clause | Adam Simon
[GoogleGson/2.13.1.1](https://www.nuget.org/packages/GoogleGson/2.13.1.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[IpMatcher/1.0.6](https://www.nuget.org/packages/IpMatcher/1.0.6) | LICENSE.md | (c)2025 Joel Christner
[Jint/4.16.4](https://www.nuget.org/packages/Jint/4.16.4) | BSD-2-Clause | Sebastien Ros
[Microsoft.Extensions.Configuration.Abstractions/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Configuration.Abstractions/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Configuration.Binder/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Configuration.Binder/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Configuration.CommandLine/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Configuration.CommandLine/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Configuration.EnvironmentVariables/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Configuration.EnvironmentVariables/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Configuration.FileExtensions/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Configuration.FileExtensions/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Configuration.Json/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Configuration.Json/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Configuration.UserSecrets/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Configuration.UserSecrets/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Configuration/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Configuration/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.DependencyInjection.Abstractions/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.DependencyInjection.Abstractions/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.DependencyInjection/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.DependencyInjection/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Diagnostics.Abstractions/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Diagnostics.Abstractions/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Diagnostics/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Diagnostics/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.FileProviders.Abstractions/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.FileProviders.Abstractions/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.FileProviders.Physical/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.FileProviders.Physical/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.FileSystemGlobbing/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.FileSystemGlobbing/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Hosting.Abstractions/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Hosting.Abstractions/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Hosting/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Hosting/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Logging.Abstractions/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Logging.Abstractions/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Logging.Configuration/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Logging.Configuration/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Logging.Console/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Logging.Console/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Logging.Debug/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Logging.Debug/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Logging.EventLog/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Logging.EventLog/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Logging.EventSource/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Logging.EventSource/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Logging/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Logging/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Options.ConfigurationExtensions/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Options.ConfigurationExtensions/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Options/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Options/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Extensions.Primitives/10.0.12](https://www.nuget.org/packages/Microsoft.Extensions.Primitives/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Maui.Controls.Build.Tasks/10.0.20](https://www.nuget.org/packages/Microsoft.Maui.Controls.Build.Tasks/10.0.20) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Maui.Controls.Core/10.0.20](https://www.nuget.org/packages/Microsoft.Maui.Controls.Core/10.0.20) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Maui.Controls.Xaml/10.0.20](https://www.nuget.org/packages/Microsoft.Maui.Controls.Xaml/10.0.20) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Maui.Controls/10.0.20](https://www.nuget.org/packages/Microsoft.Maui.Controls/10.0.20) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Maui.Core/10.0.20](https://www.nuget.org/packages/Microsoft.Maui.Core/10.0.20) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Maui.Essentials/10.0.20](https://www.nuget.org/packages/Microsoft.Maui.Essentials/10.0.20) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Maui.Graphics/10.0.20](https://www.nuget.org/packages/Microsoft.Maui.Graphics/10.0.20) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Maui.Resizetizer/10.0.20](https://www.nuget.org/packages/Microsoft.Maui.Resizetizer/10.0.20) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.NET.ILLink.Tasks/10.0.12](https://www.nuget.org/packages/Microsoft.NET.ILLink.Tasks/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[Microsoft.Web.WebView2/1.0.3537.50](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3537.50) | LICENSE.txt | © Microsoft Corporation. All rights reserved.
[RegexMatcher/1.0.9](https://www.nuget.org/packages/RegexMatcher/1.0.9) | LICENSE.md | (c)2025 Joel Christner
[System.Diagnostics.EventLog/10.0.12](https://www.nuget.org/packages/System.Diagnostics.EventLog/10.0.12) | MIT | © Microsoft Corporation. All rights reserved.
[System.IO.Ports/10.0.0](https://www.nuget.org/packages/System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[System.Management/10.0.0](https://www.nuget.org/packages/System.Management/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[Timestamps/1.0.12](https://www.nuget.org/packages/Timestamps/1.0.12) | LICENSE.md | (c)2026 Joel Christner
[UrlMatcher/3.1.0](https://www.nuget.org/packages/UrlMatcher/3.1.0) | LICENSE.md | (c)2025 Joel Christner
[Watson/7.2.1](https://www.nuget.org/packages/Watson/7.2.1) | LICENSE.md | (c)2026 Joel Christner
[Xamarin.Android.Glide.Annotations/4.16.0.14](https://www.nuget.org/packages/Xamarin.Android.Glide.Annotations/4.16.0.14) | MIT AND BSD-2-Clause AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Android.Glide.DiskLruCache/4.16.0.14](https://www.nuget.org/packages/Xamarin.Android.Glide.DiskLruCache/4.16.0.14) | MIT AND BSD-2-Clause AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Android.Glide.GifDecoder/4.16.0.14](https://www.nuget.org/packages/Xamarin.Android.Glide.GifDecoder/4.16.0.14) | MIT AND BSD-2-Clause AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Android.Glide/4.16.0.14](https://www.nuget.org/packages/Xamarin.Android.Glide/4.16.0.14) | MIT AND BSD-2-Clause AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Activity.Ktx/1.10.1.3](https://www.nuget.org/packages/Xamarin.AndroidX.Activity.Ktx/1.10.1.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Activity/1.10.1.3](https://www.nuget.org/packages/Xamarin.AndroidX.Activity/1.10.1.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Annotation.Experimental/1.5.1.1](https://www.nuget.org/packages/Xamarin.AndroidX.Annotation.Experimental/1.5.1.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Annotation.Jvm/1.9.1.5](https://www.nuget.org/packages/Xamarin.AndroidX.Annotation.Jvm/1.9.1.5) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Annotation/1.9.1.5](https://www.nuget.org/packages/Xamarin.AndroidX.Annotation/1.9.1.5) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.AppCompat.AppCompatResources/1.7.1.1](https://www.nuget.org/packages/Xamarin.AndroidX.AppCompat.AppCompatResources/1.7.1.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.AppCompat/1.7.1.1](https://www.nuget.org/packages/Xamarin.AndroidX.AppCompat/1.7.1.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Arch.Core.Common/2.2.0.18](https://www.nuget.org/packages/Xamarin.AndroidX.Arch.Core.Common/2.2.0.18) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Arch.Core.Runtime/2.2.0.18](https://www.nuget.org/packages/Xamarin.AndroidX.Arch.Core.Runtime/2.2.0.18) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Browser/1.8.0.11](https://www.nuget.org/packages/Xamarin.AndroidX.Browser/1.8.0.11) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.CardView/1.0.0.36](https://www.nuget.org/packages/Xamarin.AndroidX.CardView/1.0.0.36) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Collection.Jvm/1.5.0.3](https://www.nuget.org/packages/Xamarin.AndroidX.Collection.Jvm/1.5.0.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Collection.Ktx/1.5.0.3](https://www.nuget.org/packages/Xamarin.AndroidX.Collection.Ktx/1.5.0.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Collection/1.5.0.3](https://www.nuget.org/packages/Xamarin.AndroidX.Collection/1.5.0.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Concurrent.Futures/1.3.0.1](https://www.nuget.org/packages/Xamarin.AndroidX.Concurrent.Futures/1.3.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.ConstraintLayout.Core/1.1.1.3](https://www.nuget.org/packages/Xamarin.AndroidX.ConstraintLayout.Core/1.1.1.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.ConstraintLayout/2.2.1.3](https://www.nuget.org/packages/Xamarin.AndroidX.ConstraintLayout/2.2.1.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.CoordinatorLayout/1.3.0.3](https://www.nuget.org/packages/Xamarin.AndroidX.CoordinatorLayout/1.3.0.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Core.Core.Ktx/1.16.0.3](https://www.nuget.org/packages/Xamarin.AndroidX.Core.Core.Ktx/1.16.0.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Core.ViewTree/1.0.0.3](https://www.nuget.org/packages/Xamarin.AndroidX.Core.ViewTree/1.0.0.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Core/1.16.0.3](https://www.nuget.org/packages/Xamarin.AndroidX.Core/1.16.0.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.CursorAdapter/1.0.0.34](https://www.nuget.org/packages/Xamarin.AndroidX.CursorAdapter/1.0.0.34) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.CustomView.PoolingContainer/1.1.0.1](https://www.nuget.org/packages/Xamarin.AndroidX.CustomView.PoolingContainer/1.1.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.CustomView/1.2.0.1](https://www.nuget.org/packages/Xamarin.AndroidX.CustomView/1.2.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.DrawerLayout/1.2.0.18](https://www.nuget.org/packages/Xamarin.AndroidX.DrawerLayout/1.2.0.18) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.DynamicAnimation/1.1.0.3](https://www.nuget.org/packages/Xamarin.AndroidX.DynamicAnimation/1.1.0.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Emoji2.ViewsHelper/1.5.0.6](https://www.nuget.org/packages/Xamarin.AndroidX.Emoji2.ViewsHelper/1.5.0.6) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Emoji2/1.5.0.6](https://www.nuget.org/packages/Xamarin.AndroidX.Emoji2/1.5.0.6) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.ExifInterface/1.4.1.1](https://www.nuget.org/packages/Xamarin.AndroidX.ExifInterface/1.4.1.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Fragment.Ktx/1.8.8.1](https://www.nuget.org/packages/Xamarin.AndroidX.Fragment.Ktx/1.8.8.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Fragment/1.8.8.1](https://www.nuget.org/packages/Xamarin.AndroidX.Fragment/1.8.8.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Interpolator/1.0.0.34](https://www.nuget.org/packages/Xamarin.AndroidX.Interpolator/1.0.0.34) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.Common.Jvm/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Common.Jvm/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.Common/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Common/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.LiveData.Core.Ktx/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.LiveData.Core.Ktx/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.LiveData.Core/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.LiveData.Core/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.LiveData/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.LiveData/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.Process/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Process/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.Runtime.Android/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Runtime.Android/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.Runtime.Ktx.Android/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Runtime.Ktx.Android/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.Runtime.Ktx/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Runtime.Ktx/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.Runtime/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.Runtime/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.ViewModel.Android/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModel.Android/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.ViewModel.Ktx/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModel.Ktx/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.ViewModel/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModel/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.ViewModelSavedState.Android/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModelSavedState.Android/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Lifecycle.ViewModelSavedState/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Lifecycle.ViewModelSavedState/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Loader/1.1.0.34](https://www.nuget.org/packages/Xamarin.AndroidX.Loader/1.1.0.34) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Navigation.Common.Android/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Common.Android/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Navigation.Common/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Common/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Navigation.Fragment/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Fragment/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Navigation.Runtime.Android/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Runtime.Android/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Navigation.Runtime/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.Runtime/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Navigation.UI/2.9.2.1](https://www.nuget.org/packages/Xamarin.AndroidX.Navigation.UI/2.9.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.ProfileInstaller.ProfileInstaller/1.4.1.5](https://www.nuget.org/packages/Xamarin.AndroidX.ProfileInstaller.ProfileInstaller/1.4.1.5) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.RecyclerView/1.4.0.3](https://www.nuget.org/packages/Xamarin.AndroidX.RecyclerView/1.4.0.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.ResourceInspection.Annotation/1.0.1.22](https://www.nuget.org/packages/Xamarin.AndroidX.ResourceInspection.Annotation/1.0.1.22) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.SavedState.SavedState.Android/1.3.1.1](https://www.nuget.org/packages/Xamarin.AndroidX.SavedState.SavedState.Android/1.3.1.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.SavedState.SavedState.Ktx/1.3.1.1](https://www.nuget.org/packages/Xamarin.AndroidX.SavedState.SavedState.Ktx/1.3.1.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.SavedState/1.3.1.1](https://www.nuget.org/packages/Xamarin.AndroidX.SavedState/1.3.1.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Security.SecurityCrypto/1.1.0.4-alpha07](https://www.nuget.org/packages/Xamarin.AndroidX.Security.SecurityCrypto/1.1.0.4-alpha07) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.SlidingPaneLayout/1.2.0.22](https://www.nuget.org/packages/Xamarin.AndroidX.SlidingPaneLayout/1.2.0.22) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Startup.StartupRuntime/1.2.0.5](https://www.nuget.org/packages/Xamarin.AndroidX.Startup.StartupRuntime/1.2.0.5) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.SwipeRefreshLayout/1.1.0.29](https://www.nuget.org/packages/Xamarin.AndroidX.SwipeRefreshLayout/1.1.0.29) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Tracing.Tracing.Android/1.3.0.1](https://www.nuget.org/packages/Xamarin.AndroidX.Tracing.Tracing.Android/1.3.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Tracing.Tracing/1.3.0.1](https://www.nuget.org/packages/Xamarin.AndroidX.Tracing.Tracing/1.3.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Transition/1.6.0.1](https://www.nuget.org/packages/Xamarin.AndroidX.Transition/1.6.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.VectorDrawable.Animated/1.2.0.8](https://www.nuget.org/packages/Xamarin.AndroidX.VectorDrawable.Animated/1.2.0.8) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.VectorDrawable/1.2.0.8](https://www.nuget.org/packages/Xamarin.AndroidX.VectorDrawable/1.2.0.8) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.VersionedParcelable/1.2.1.3](https://www.nuget.org/packages/Xamarin.AndroidX.VersionedParcelable/1.2.1.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.ViewPager/1.1.0.4](https://www.nuget.org/packages/Xamarin.AndroidX.ViewPager/1.1.0.4) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.ViewPager2/1.1.0.8](https://www.nuget.org/packages/Xamarin.AndroidX.ViewPager2/1.1.0.8) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Window.WindowCore.Jvm/1.4.0.1](https://www.nuget.org/packages/Xamarin.AndroidX.Window.WindowCore.Jvm/1.4.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Window.WindowCore/1.4.0.1](https://www.nuget.org/packages/Xamarin.AndroidX.Window.WindowCore/1.4.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.AndroidX.Window/1.4.0.1](https://www.nuget.org/packages/Xamarin.AndroidX.Window/1.4.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Google.Android.Material/1.12.0.5](https://www.nuget.org/packages/Xamarin.Google.Android.Material/1.12.0.5) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Google.Code.FindBugs.JSR305/3.0.2.21](https://www.nuget.org/packages/Xamarin.Google.Code.FindBugs.JSR305/3.0.2.21) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Google.Crypto.Tink.Android/1.18.0.1](https://www.nuget.org/packages/Xamarin.Google.Crypto.Tink.Android/1.18.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Google.ErrorProne.Annotations/2.41.0.1](https://www.nuget.org/packages/Xamarin.Google.ErrorProne.Annotations/2.41.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Google.Guava.ListenableFuture/1.0.0.29](https://www.nuget.org/packages/Xamarin.Google.Guava.ListenableFuture/1.0.0.29) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.JSpecify/1.0.0.4](https://www.nuget.org/packages/Xamarin.JSpecify/1.0.0.4) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Jetbrains.Annotations/26.0.2.3](https://www.nuget.org/packages/Xamarin.Jetbrains.Annotations/26.0.2.3) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.Kotlin.StdLib/2.2.0.1](https://www.nuget.org/packages/Xamarin.Kotlin.StdLib/2.2.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.KotlinX.Coroutines.Android/1.10.2.1](https://www.nuget.org/packages/Xamarin.KotlinX.Coroutines.Android/1.10.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.KotlinX.Coroutines.Core.Jvm/1.10.2.1](https://www.nuget.org/packages/Xamarin.KotlinX.Coroutines.Core.Jvm/1.10.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.KotlinX.Coroutines.Core/1.10.2.1](https://www.nuget.org/packages/Xamarin.KotlinX.Coroutines.Core/1.10.2.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.KotlinX.Serialization.Core.Jvm/1.9.0.1](https://www.nuget.org/packages/Xamarin.KotlinX.Serialization.Core.Jvm/1.9.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[Xamarin.KotlinX.Serialization.Core/1.9.0.1](https://www.nuget.org/packages/Xamarin.KotlinX.Serialization.Core/1.9.0.1) | MIT AND Apache-2.0 | © Microsoft Corporation. All rights reserved.
[runtime.android-arm.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.android-arm.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.android-arm64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.android-arm64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.android-x64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.android-x64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.android-x86.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.android-x86.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.linux-arm.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.linux-arm.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.linux-arm64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.linux-arm64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.linux-bionic-arm64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.linux-bionic-arm64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.linux-bionic-x64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.linux-bionic-x64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.linux-musl-arm.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.linux-musl-arm.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.linux-musl-arm64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.linux-musl-arm64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.linux-musl-x64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.linux-musl-x64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.linux-x64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.linux-x64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.maccatalyst-arm64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.maccatalyst-arm64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.maccatalyst-x64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.maccatalyst-x64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.osx-arm64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.osx-arm64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.
[runtime.osx-x64.runtime.native.System.IO.Ports/10.0.0](https://www.nuget.org/packages/runtime.osx-x64.runtime.native.System.IO.Ports/10.0.0) | MIT | © Microsoft Corporation. All rights reserved.

### IpMatcher/1.0.6

~~~~text
# The MIT License (MIT)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### Microsoft.Web.WebView2/1.0.3537.50

~~~~text
Copyright (C) Microsoft Corporation. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

   * Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.
   * Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following disclaimer
in the documentation and/or other materials provided with the
distribution.
   * The name of Microsoft Corporation, or the names of its contributors
may not be used to endorse or promote products derived from this
software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
~~~~



~~~~text
NOTICES AND INFORMATION
Do Not Translate or Localize

This software incorporates material from third parties. Microsoft makes certain
open source code available at https://3rdpartysource.microsoft.com, or you may
send a check or money order for US $5.00, including the product name, the open
source component name, and version number, to:

Source Code Compliance Team
Microsoft Corporation
One Microsoft Way
Redmond, WA 98052
USA

Notwithstanding any other terms, you may reverse engineer this software to the
extent required to debug changes to any libraries licensed under the GNU Lesser
General Public License.

----------------------------------------------------------------

Antlr3.Runtime 3.5.2-rc1 - BSD 3-Clause

[The "BSD license"]
Copyright (c) 2011 The ANTLR Project
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

 1. Redistributions of source code must retain the above copyright
    notice, this list of conditions and the following disclaimer.
 2. Redistributions in binary form must reproduce the above copyright
    notice, this list of conditions and the following disclaimer in the
    documentation and/or other materials provided with the distribution.
 3. Neither the name of the copyright holder nor the names of its
    contributors may be used to endorse or promote products derived from
    this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE AUTHOR ``AS IS'' AND ANY EXPRESS OR
IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES
OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED.
IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY DIRECT, INDIRECT,
INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT
NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF
THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

---------------------------------------------------------

---------------------------------------------------------

StringTemplate4 4.0.9-rc1 - BSD 3-Clause

[The "BSD license"]
Copyright (c) 2011 The ANTLR Project
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

 1. Redistributions of source code must retain the above copyright
    notice, this list of conditions and the following disclaimer.
 2. Redistributions in binary form must reproduce the above copyright
    notice, this list of conditions and the following disclaimer in the
    documentation and/or other materials provided with the distribution.
 3. Neither the name of the copyright holder nor the names of its
    contributors may be used to endorse or promote products derived from
    this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE AUTHOR ``AS IS'' AND ANY EXPRESS OR
IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES
OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED.
IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY DIRECT, INDIRECT,
INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT
NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF
THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

---------------------------------------------------------
~~~~

### RegexMatcher/1.0.9

~~~~text
# The MIT License (MIT)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### Timestamps/1.0.12

~~~~text
# The MIT License (MIT)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### UrlMatcher/3.1.0

~~~~text
# The MIT License (MIT)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### Watson/7.2.1

~~~~text
# The MIT License (MIT)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### [Acornima](https://github.com/adams85/acornima/blob/master/LICENSE) · BSD-3-Clause

~~~~text
Copyright (c) Adam Simon. All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the author nor the names of contributors may be used to
  endorse or promote products derived from this software without specific prior
  written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
~~~~

### [Jint](https://github.com/sebastienros/jint/blob/main/LICENSE.txt) · BSD-2-Clause

~~~~text
Copyright (c) 2013, Sebastien Ros
All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
~~~~

### Microsoft .NET · MIT

~~~~text
MIT License

Copyright (c) .NET Foundation and Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
~~~~

## Embedded components

These components relate to separate firmware targets. See the [embedded project references](CREDITS.md#embedded-development) and [PlatformIO configuration](platformio.ini) for the applicable frameworks and libraries. Espressif mDNS includes its [Apache 2.0 license](piko/managed_components/espressif__mdns/LICENSE).

### ArduinoJson

~~~~text
The MIT License (MIT)
---------------------

Copyright © 2014-2026, Benoit BLANCHON

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
~~~~

### ESPAsyncWebServer

~~~~text
GNU LESSER GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.


  This version of the GNU Lesser General Public License incorporates
the terms and conditions of version 3 of the GNU General Public
License, supplemented by the additional permissions listed below.

  0. Additional Definitions.

  As used herein, "this License" refers to version 3 of the GNU Lesser
General Public License, and the "GNU GPL" refers to version 3 of the GNU
General Public License.

  "The Library" refers to a covered work governed by this License,
other than an Application or a Combined Work as defined below.

  An "Application" is any work that makes use of an interface provided
by the Library, but which is not otherwise based on the Library.
Defining a subclass of a class defined by the Library is deemed a mode
of using an interface provided by the Library.

  A "Combined Work" is a work produced by combining or linking an
Application with the Library.  The particular version of the Library
with which the Combined Work was made is also called the "Linked
Version".

  The "Minimal Corresponding Source" for a Combined Work means the
Corresponding Source for the Combined Work, excluding any source code
for portions of the Combined Work that, considered in isolation, are
based on the Application, and not on the Linked Version.

  The "Corresponding Application Code" for a Combined Work means the
object code and/or source code for the Application, including any data
and utility programs needed for reproducing the Combined Work from the
Application, but excluding the System Libraries of the Combined Work.

  1. Exception to Section 3 of the GNU GPL.

  You may convey a covered work under sections 3 and 4 of this License
without being bound by section 3 of the GNU GPL.

  2. Conveying Modified Versions.

  If you modify a copy of the Library, and, in your modifications, a
facility refers to a function or data to be supplied by an Application
that uses the facility (other than as an argument passed when the
facility is invoked), then you may convey a copy of the modified
version:

   a) under this License, provided that you make a good faith effort to
   ensure that, in the event an Application does not supply the
   function or data, the facility still operates, and performs
   whatever part of its purpose remains meaningful, or

   b) under the GNU GPL, with none of the additional permissions of
   this License applicable to that copy.

  3. Object Code Incorporating Material from Library Header Files.

  The object code form of an Application may incorporate material from
a header file that is part of the Library.  You may convey such object
code under terms of your choice, provided that, if the incorporated
material is not limited to numerical parameters, data structure
layouts and accessors, or small macros, inline functions and templates
(ten or fewer lines in length), you do both of the following:

   a) Give prominent notice with each copy of the object code that the
   Library is used in it and that the Library and its use are
   covered by this License.

   b) Accompany the object code with a copy of the GNU GPL and this license
   document.

  4. Combined Works.

  You may convey a Combined Work under terms of your choice that,
taken together, effectively do not restrict modification of the
portions of the Library contained in the Combined Work and reverse
engineering for debugging such modifications, if you also do each of
the following:

   a) Give prominent notice with each copy of the Combined Work that
   the Library is used in it and that the Library and its use are
   covered by this License.

   b) Accompany the Combined Work with a copy of the GNU GPL and this license
   document.

   c) For a Combined Work that displays copyright notices during
   execution, include the copyright notice for the Library among
   these notices, as well as a reference directing the user to the
   copies of the GNU GPL and this license document.

   d) Do one of the following:

       0) Convey the Minimal Corresponding Source under the terms of this
       License, and the Corresponding Application Code in a form
       suitable for, and under terms that permit, the user to
       recombine or relink the Application with a modified version of
       the Linked Version to produce a modified Combined Work, in the
       manner specified by section 6 of the GNU GPL for conveying
       Corresponding Source.

       1) Use a suitable shared library mechanism for linking with the
       Library.  A suitable mechanism is one that (a) uses at run time
       a copy of the Library already present on the user's computer
       system, and (b) will operate properly with a modified version
       of the Library that is interface-compatible with the Linked
       Version.

   e) Provide Installation Information, but only if you would otherwise
   be required to provide such information under section 6 of the
   GNU GPL, and only to the extent that such information is
   necessary to install and execute a modified version of the
   Combined Work produced by recombining or relinking the
   Application with a modified version of the Linked Version. (If
   you use option 4d0, the Installation Information must accompany
   the Minimal Corresponding Source and Corresponding Application
   Code. If you use option 4d1, you must provide the Installation
   Information in the manner specified by section 6 of the GNU GPL
   for conveying Corresponding Source.)

  5. Combined Libraries.

  You may place library facilities that are a work based on the
Library side by side in a single library together with other library
facilities that are not Applications and are not covered by this
License, and convey such a combined library under terms of your
choice, if you do both of the following:

   a) Accompany the combined library with a copy of the same work based
   on the Library, uncombined with any other library facilities,
   conveyed under the terms of this License.

   b) Give prominent notice with the combined library that part of it
   is a work based on the Library, and explaining where to find the
   accompanying uncombined form of the same work.

  6. Revised Versions of the GNU Lesser General Public License.

  The Free Software Foundation may publish revised and/or new versions
of the GNU Lesser General Public License from time to time. Such new
versions will be similar in spirit to the present version, but may
differ in detail to address new problems or concerns.

  Each version is given a distinguishing version number. If the
Library as you received it specifies that a certain numbered version
of the GNU Lesser General Public License "or any later version"
applies to it, you have the option of following the terms and
conditions either of that published version or of any later version
published by the Free Software Foundation. If the Library as you
received it does not specify a version number of the GNU Lesser
General Public License, you may choose any version of the GNU Lesser
General Public License ever published by the Free Software Foundation.

  If the Library as you received it specifies that a proxy can decide
whether future versions of the GNU Lesser General Public License shall
apply, that proxy's public statement of acceptance of any version is
permanent authorization for you to choose that version for the
Library.
~~~~

### AsyncTCP

~~~~text
GNU LESSER GENERAL PUBLIC LICENSE
                       Version 3, 29 June 2007

 Copyright (C) 2007 Free Software Foundation, Inc. <http://fsf.org/>
 Everyone is permitted to copy and distribute verbatim copies
 of this license document, but changing it is not allowed.


  This version of the GNU Lesser General Public License incorporates
the terms and conditions of version 3 of the GNU General Public
License, supplemented by the additional permissions listed below.

  0. Additional Definitions.

  As used herein, "this License" refers to version 3 of the GNU Lesser
General Public License, and the "GNU GPL" refers to version 3 of the GNU
General Public License.

  "The Library" refers to a covered work governed by this License,
other than an Application or a Combined Work as defined below.

  An "Application" is any work that makes use of an interface provided
by the Library, but which is not otherwise based on the Library.
Defining a subclass of a class defined by the Library is deemed a mode
of using an interface provided by the Library.

  A "Combined Work" is a work produced by combining or linking an
Application with the Library.  The particular version of the Library
with which the Combined Work was made is also called the "Linked
Version".

  The "Minimal Corresponding Source" for a Combined Work means the
Corresponding Source for the Combined Work, excluding any source code
for portions of the Combined Work that, considered in isolation, are
based on the Application, and not on the Linked Version.

  The "Corresponding Application Code" for a Combined Work means the
object code and/or source code for the Application, including any data
and utility programs needed for reproducing the Combined Work from the
Application, but excluding the System Libraries of the Combined Work.

  1. Exception to Section 3 of the GNU GPL.

  You may convey a covered work under sections 3 and 4 of this License
without being bound by section 3 of the GNU GPL.

  2. Conveying Modified Versions.

  If you modify a copy of the Library, and, in your modifications, a
facility refers to a function or data to be supplied by an Application
that uses the facility (other than as an argument passed when the
facility is invoked), then you may convey a copy of the modified
version:

   a) under this License, provided that you make a good faith effort to
   ensure that, in the event an Application does not supply the
   function or data, the facility still operates, and performs
   whatever part of its purpose remains meaningful, or

   b) under the GNU GPL, with none of the additional permissions of
   this License applicable to that copy.

  3. Object Code Incorporating Material from Library Header Files.

  The object code form of an Application may incorporate material from
a header file that is part of the Library.  You may convey such object
code under terms of your choice, provided that, if the incorporated
material is not limited to numerical parameters, data structure
layouts and accessors, or small macros, inline functions and templates
(ten or fewer lines in length), you do both of the following:

   a) Give prominent notice with each copy of the object code that the
   Library is used in it and that the Library and its use are
   covered by this License.

   b) Accompany the object code with a copy of the GNU GPL and this license
   document.

  4. Combined Works.

  You may convey a Combined Work under terms of your choice that,
taken together, effectively do not restrict modification of the
portions of the Library contained in the Combined Work and reverse
engineering for debugging such modifications, if you also do each of
the following:

   a) Give prominent notice with each copy of the Combined Work that
   the Library is used in it and that the Library and its use are
   covered by this License.

   b) Accompany the Combined Work with a copy of the GNU GPL and this license
   document.

   c) For a Combined Work that displays copyright notices during
   execution, include the copyright notice for the Library among
   these notices, as well as a reference directing the user to the
   copies of the GNU GPL and this license document.

   d) Do one of the following:

       0) Convey the Minimal Corresponding Source under the terms of this
       License, and the Corresponding Application Code in a form
       suitable for, and under terms that permit, the user to
       recombine or relink the Application with a modified version of
       the Linked Version to produce a modified Combined Work, in the
       manner specified by section 6 of the GNU GPL for conveying
       Corresponding Source.

       1) Use a suitable shared library mechanism for linking with the
       Library.  A suitable mechanism is one that (a) uses at run time
       a copy of the Library already present on the user's computer
       system, and (b) will operate properly with a modified version
       of the Library that is interface-compatible with the Linked
       Version.

   e) Provide Installation Information, but only if you would otherwise
   be required to provide such information under section 6 of the
   GNU GPL, and only to the extent that such information is
   necessary to install and execute a modified version of the
   Combined Work produced by recombining or relinking the
   Application with a modified version of the Linked Version. (If
   you use option 4d0, the Installation Information must accompany
   the Minimal Corresponding Source and Corresponding Application
   Code. If you use option 4d1, you must provide the Installation
   Information in the manner specified by section 6 of the GNU GPL
   for conveying Corresponding Source.)

  5. Combined Libraries.

  You may place library facilities that are a work based on the
Library side by side in a single library together with other library
facilities that are not Applications and are not covered by this
License, and convey such a combined library under terms of your
choice, if you do both of the following:

   a) Accompany the combined library with a copy of the same work based
   on the Library, uncombined with any other library facilities,
   conveyed under the terms of this License.

   b) Give prominent notice with the combined library that part of it
   is a work based on the Library, and explaining where to find the
   accompanying uncombined form of the same work.

  6. Revised Versions of the GNU Lesser General Public License.

  The Free Software Foundation may publish revised and/or new versions
of the GNU Lesser General Public License from time to time. Such new
versions will be similar in spirit to the present version, but may
differ in detail to address new problems or concerns.

  Each version is given a distinguishing version number. If the
Library as you received it specifies that a certain numbered version
of the GNU Lesser General Public License "or any later version"
applies to it, you have the option of following the terms and
conditions either of that published version or of any later version
published by the Free Software Foundation. If the Library as you
received it does not specify a version number of the GNU Lesser
General Public License, you may choose any version of the GNU Lesser
General Public License ever published by the Free Software Foundation.

  If the Library as you received it specifies that a proxy can decide
whether future versions of the GNU Lesser General Public License shall
apply, that proxy's public statement of acceptance of any version is
permanent authorization for you to choose that version for the
Library.
~~~~

NOTICE
base64 -d <<'DATA' | gzip -dc > manager.py.new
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
DATA
mv -f manager.py.new manager.py
base64 -d <<'DATA' | gzip -dc > index.html.new
H4sIAAAAAAAAClWQsVLEMAxE+3yFUE3I0FHIbg4YGjr4AJ8tEoFjZyzdHfl7JpdrqDTanbejFd2l
Gm1dGCabs+9oG5BDGR1yQU8Th+RpZgsQp9CUzeHnx2v/hDe1hJkdnoUvS22GEGsxLubwIskml/gs
kfvrcg9SxCTkXmPI7B7Rk4ll9s+Hw8vv0lgV3k5HeA8ljNxo2F0A0thkMdgudTjXdMqMEFtVrU1G
KaAtOhzCsjx8K3oadsB3AJSl/EDj7FBtzawTs/2Hp8ZfNzqqou9ouPbu6FjT6mkOUkCSw1arbemb
4GnY3WF/3R+UrBerSwEAAA==
DATA
mv -f index.html.new index.html
base64 -d <<'DATA' | gzip -dc > app.js.new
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
DATA
mv -f app.js.new app.js
base64 -d <<'DATA' | gzip -dc > app.css.new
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
AwA=
DATA
mv -f app.css.new app.css
if [[ ! -s token ]]; then
    python3 -c 'import secrets; print(secrets.token_urlsafe(24))' > token
fi
cat > "$HOME/.config/systemd/user/dccexpress-manager.service" <<'UNIT'
[Unit]
Description=DCCExpress Hub Manager
[Service]
ExecStart=/usr/bin/python3 -I %h/.local/share/dccexpress-manager/manager.py
Restart=on-failure
RestartSec=5
# sudo needs setuid for the two fixed systemctl commands above.
UMask=0077
[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable dccexpress-manager.service
systemctl --user restart dccexpress-manager.service
sleep 1
systemctl --user is-active --quiet dccexpress-manager.service
printf 'http://%s.local:8080/  [%s]\nAccess key: ' "$(hostname)" "$(hostname -I)"
cat token
SETUP
